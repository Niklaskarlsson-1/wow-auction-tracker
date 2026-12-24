import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createSession, deleteSession, safeNext, SESSION_COOKIE, setSessionCookie } from '../lib/auth.ts';
import { badRequest, HttpError } from '../lib/errors.ts';
import { OAUTH_BASE } from '../ingest/blizzard.ts';
import type { Ctx } from '../app.ts';

const STATE_COOKIE = 'oauth_state';

/**
 * Sign-in with Battle.net (OAuth 2.0 authorization code flow):
 *   1. /login sends the browser to Battle.net with a random "state" that is also stored in a cookie,
 *   2. Battle.net sends it back to /callback with a one-time code and the same state,
 *   3. the server checks the state, swaps the code for a token and reads the BattleTag.
 * The app never sees the user's Blizzard password.
 *
 * Guests can also try the app without a Blizzard account; each guest gets their own account.
 */
export function authRoutes(ctx: Ctx) {
  const { prisma, now, secureCookies, oauth, fetch } = ctx;
  const r = Router();

  const limiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !ctx.rateLimit,
    handler: (_req, res) => res.status(429).json({ error: 'Too many attempts. Please wait a moment.' }),
  });

  async function signIn(res: Parameters<typeof setSessionCookie>[0], userId: string) {
    const session = await createSession(prisma, userId, now());
    setSessionCookie(res, session.token, session.expiresAt, secureCookies);
  }

  r.get('/config', (_req, res) => {
    res.json({ battlenet: Boolean(oauth) });
  });

  r.get('/me', (req, res) => {
    res.json(req.user ?? null);
  });

  r.get('/login', limiter, (req, res) => {
    if (!oauth) throw new HttpError(503, 'Battle.net sign-in is not configured. Continue as a guest instead.');
    const state = randomBytes(24).toString('base64url');
    res.cookie(STATE_COOKIE, JSON.stringify({ state, next: safeNext(req.query.next) }), {
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookies,
      maxAge: 10 * 60_000,
      path: '/api/auth',
    });
    const url = new URL(`${OAUTH_BASE}/authorize`);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: oauth.clientId,
      redirect_uri: `${oauth.appUrl}/api/auth/callback`,
      scope: 'openid',
      state,
    }).toString();
    res.redirect(url.toString());
  });

  r.get('/callback', limiter, async (req, res) => {
    if (!oauth) throw new HttpError(503, 'Battle.net sign-in is not configured.');
    let saved: { state?: string; next?: string } = {};
    try {
      saved = JSON.parse(String(req.cookies?.[STATE_COOKIE] ?? '{}'));
    } catch {
      // Treated as a missing state below.
    }
    res.clearCookie(STATE_COOKIE, { path: '/api/auth' });

    if (req.query.error) return res.redirect('/?signin=cancelled');
    const state = String(req.query.state ?? '');
    const code = String(req.query.code ?? '');
    // The state must match the cookie, so nobody can make a victim sign in to the attacker's account.
    const valid = saved.state && state && saved.state.length === state.length && timingSafeEqual(Buffer.from(saved.state), Buffer.from(state));
    if (!valid || !code) throw badRequest('The sign-in link has expired. Please try again.');

    const tokenRes = await fetch(`${OAUTH_BASE}/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${oauth.clientId}:${oauth.clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: `${oauth.appUrl}/api/auth/callback` }).toString(),
    });
    if (!tokenRes.ok) throw new HttpError(502, 'Battle.net did not accept the sign-in. Please try again.');
    const { access_token } = (await tokenRes.json()) as { access_token: string };

    const infoRes = await fetch(`${OAUTH_BASE}/userinfo`, { headers: { Authorization: `Bearer ${access_token}` } });
    if (!infoRes.ok) throw new HttpError(502, 'Could not read your Battle.net account.');
    const info = (await infoRes.json()) as { sub: string; battletag?: string };

    const user = await prisma.user.upsert({
      where: { battlenetId: `bnet:${info.sub}` },
      update: { battletag: info.battletag ?? 'Adventurer' },
      create: { battlenetId: `bnet:${info.sub}`, battletag: info.battletag ?? 'Adventurer' },
    });
    await signIn(res, user.id);
    res.redirect(safeNext(saved.next));
  });

  r.post('/guest', limiter, async (_req, res) => {
    // Guests can't sign in again once their session is gone, so those accounts are just leftovers.
    const current = now();
    await prisma.user.deleteMany({
      where: {
        battlenetId: { startsWith: 'guest:' },
        createdAt: { lt: new Date(current.getTime() - 86_400_000) },
        sessions: { none: { expiresAt: { gt: current } } },
      },
    });
    const user = await prisma.user.create({
      data: { battlenetId: `guest:${randomBytes(12).toString('hex')}`, battletag: `Guest#${randomInt(1000, 10000)}` },
    });
    await signIn(res, user.id);
    res.status(201).json({ id: user.id, battletag: user.battletag });
  });

  r.post('/logout', async (req, res) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token === 'string') await deleteSession(prisma, token);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.status(204).end();
  });

  return r;
}
