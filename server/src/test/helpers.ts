import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { inject } from 'vitest';
import { createApp, type AppDeps } from '../app.ts';
import { ingest } from '../ingest/pipeline.ts';
import type { CommoditySnapshot, ItemInfo, MarketSource, RawAuction } from '../ingest/types.ts';

export const prisma = new PrismaClient({ datasourceUrl: inject('databaseUrl') });

export const HOUR = 3_600_000;
/** A fixed point in time: Monday 30 November 2026, 12:00 UTC. */
export const T0 = new Date('2026-11-30T12:00:00Z');
export const hoursAfter = (n: number) => new Date(T0.getTime() + n * HOUR);

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Notification", "Alert", "RecipeReagent", "Recipe", "WatchedItem", "Session", "User", "HourlyPrice", "Snapshot", "DailyPrice", "LatestPrice", "Item" CASCADE'
  );
}

export const ITEMS: Record<number, ItemInfo> = {
  1: { id: 1, name: 'Copper Ore', quality: 'COMMON', icon: null, itemClass: 'Ore' },
  2: { id: 2, name: 'Silk Cloth', quality: 'COMMON', icon: null, itemClass: 'Cloth' },
  3: { id: 3, name: 'Healing Potion', quality: 'UNCOMMON', icon: null, itemClass: 'Potion' },
  4: { id: 4, name: 'Rare Gem', quality: 'RARE', icon: null, itemClass: 'Gem' },
};

/** A market source whose listings the test decides. Counts item lookups. */
export class FakeSource implements MarketSource {
  readonly name = 'demo' as const;
  readonly region = 'test';
  itemLookups: number[] = [];
  constructor(public next: CommoditySnapshot = { takenAt: T0, auctions: [] }) {}
  async fetchCommodities() {
    return this.next;
  }
  async fetchItem(id: number) {
    this.itemLookups.push(id);
    return ITEMS[id] ?? null;
  }
}

/** Listings where each item's minimum price is the given value, plus two dearer listings. */
export function listings(prices: Record<number, number>, quantity = 200): RawAuction[] {
  // Three listings per item (a real market), the cheapest at the given price.
  return Object.entries(prices).flatMap(([id, price]) => [
    { itemId: Number(id), quantity, unitPrice: price },
    { itemId: Number(id), quantity, unitPrice: Math.round(price * 1.1) },
    { itemId: Number(id), quantity, unitPrice: Math.round(price * 1.2) },
  ]);
}

/** Stores one snapshot per entry, an hour apart, starting at the given hour offset from T0. */
export async function ingestSeries(source: FakeSource, series: Record<number, number>[], startHour = 0) {
  for (const [i, prices] of series.entries()) {
    await ingest(prisma, source, { snapshot: { takenAt: hoursAfter(startHour + i), auctions: listings(prices) } });
  }
}

export function makeApp(deps: Partial<AppDeps> = {}) {
  return createApp({ prisma, rateLimit: false, ...deps });
}

/** Signs in as a new guest and returns an agent that sends the session cookie. */
export async function guest(app: Parameters<typeof request.agent>[0]) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/guest').send({});
  if (res.status !== 201) throw new Error(`Guest sign-in failed: ${res.status}`);
  return { agent, user: res.body as { id: string; battletag: string } };
}
