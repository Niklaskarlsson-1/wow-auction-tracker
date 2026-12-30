import cookieParser from 'cookie-parser';
import express, { type RequestHandler } from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import { loadUser } from './lib/auth.ts';
import { errorHandler, HttpError } from './lib/errors.ts';
import { MarketService } from './lib/market.ts';
import { authRoutes } from './routes/auth.ts';
import { marketRoutes } from './routes/market.ts';
import { userRoutes } from './routes/user.ts';

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  /** Public address of the app, for example https://example.onrender.com. */
  appUrl: string;
}

export interface AppDeps {
  prisma: PrismaClient;
  /** Battle.net sign-in. Without it only guest sign-in is available. */
  oauth?: OAuthConfig | null;
  /** Injected so tests can fake Battle.net. */
  fetch?: typeof fetch;
  now?: () => Date;
  secureCookies?: boolean;
  rateLimit?: boolean;
  /** Folder with the built React app, which the server then also serves. */
  clientDist?: string;
}

export interface Ctx {
  prisma: PrismaClient;
  market: MarketService;
  oauth: OAuthConfig | null;
  fetch: typeof fetch;
  now: () => Date;
  secureCookies: boolean;
  rateLimit: boolean;
}

/**
 * CSRF protection: requests that change data must be sent as JSON. A form on another
 * site cannot send JSON without the browser asking the server first, and together with
 * SameSite cookies that stops forged requests. (DELETE can't be sent cross-site without
 * that check either, so it is not inspected.)
 */
const requireJson: RequestHandler = (req, _res, next) => {
  if (['POST', 'PUT', 'PATCH'].includes(req.method) && !req.is('application/json')) {
    throw new HttpError(415, 'Requests must be sent as JSON.');
  }
  next();
};

export function createApp(deps: AppDeps) {
  const ctx: Ctx = {
    prisma: deps.prisma,
    market: new MarketService(deps.prisma),
    oauth: deps.oauth ?? null,
    fetch: deps.fetch ?? fetch,
    now: deps.now ?? (() => new Date()),
    secureCookies: deps.secureCookies ?? false,
    rateLimit: deps.rateLimit ?? true,
  };

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        // Item icons are served from Blizzard's CDN.
        directives: { 'img-src': ["'self'", 'data:', 'https://render.worldofwarcraft.com', 'https://*.blizzard.com'] },
      },
    })
  );
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(requireJson);
  api.use(loadUser(ctx.prisma, ctx.now));
  api.get('/health', (_req, res) => res.json({ ok: true }));
  api.use('/auth', authRoutes(ctx));
  api.use(marketRoutes(ctx));
  api.use(userRoutes(ctx));
  api.use(() => {
    throw new HttpError(404, 'Not found.');
  });
  app.use('/api', api);

  if (deps.clientDist && existsSync(deps.clientDist)) {
    // Vite puts a hash of the content in these file names, so a changed file always gets a new address.
    app.use('/assets', express.static(path.join(deps.clientDist, 'assets'), { immutable: true, maxAge: '1y' }), (_req, res) => {
      res.sendStatus(404);
    });
    app.use(express.static(deps.clientDist, { index: false, maxAge: '1h' }));
    app.get('/{*path}', (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(deps.clientDist!, 'index.html'), { cacheControl: false });
    });
  }

  app.use(errorHandler);
  return app;
}
