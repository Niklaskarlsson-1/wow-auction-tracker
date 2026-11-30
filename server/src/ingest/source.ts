import { BlizzardSource } from './blizzard.ts';
import { DemoSource } from './demo.ts';
import type { MarketSource } from './types.ts';

export function hasBlizzardCredentials(env = process.env) {
  return Boolean(env.BLIZZARD_CLIENT_ID && env.BLIZZARD_CLIENT_SECRET);
}

/** Blizzard's API when credentials are set, otherwise the demo market. */
export function sourceFromEnv(env = process.env): MarketSource {
  return hasBlizzardCredentials(env)
    ? new BlizzardSource({ clientId: env.BLIZZARD_CLIENT_ID!, clientSecret: env.BLIZZARD_CLIENT_SECRET!, region: env.BLIZZARD_REGION || 'eu' })
    : new DemoSource();
}
