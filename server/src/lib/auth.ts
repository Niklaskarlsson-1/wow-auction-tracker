import { createHash, randomBytes } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import type { User } from '@ah/shared';
import { unauthorized } from './errors.ts';

export const SESSION_COOKIE = 'sid';
export const SESSION_DAYS = 30;

// Sessions: a random token in an httpOnly cookie. The database only stores its hash.

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createSession(prisma: PrismaClient, userId: string, now: Date) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  // Clean up sessions that have expired.
  await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.session.create({ data: { id: hashToken(token), userId, expiresAt } });
  return { token, expiresAt };
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date, secure: boolean) {
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, expires: expiresAt, path: '/' });
}

export async function deleteSession(prisma: PrismaClient, token: string) {
  await prisma.session.deleteMany({ where: { id: hashToken(token) } });
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

/** Reads the session cookie and sets req.user when it is valid. Does not require sign-in. */
export function loadUser(prisma: PrismaClient, now: () => Date): RequestHandler {
  return async (req, _res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || !token) return next();
    const session = await prisma.session.findUnique({ where: { id: hashToken(token) }, include: { user: true } });
    if (session && session.expiresAt > now()) req.user = { id: session.user.id, battletag: session.user.battletag };
    next();
  };
}

export const requireUser: RequestHandler = (req, _res, next) => {
  if (!req.user) throw unauthorized();
  next();
};

/** Only same-site paths, so a crafted link can't send people to another site after sign-in. */
export function safeNext(next: unknown): string {
  return typeof next === 'string' && next.startsWith('/') && !/^\/[/\\]/.test(next) && !next.includes('\\') ? next : '/';
}
