import { beforeEach, describe, expect, it } from 'vitest';
import { FakeSource, hoursAfter, ingestSeries, listings, prisma, resetDb, T0 } from '../test/helpers.ts';
import { ingest } from './pipeline.ts';

beforeEach(resetDb);

describe('ingest', () => {
  it('stores a snapshot, the latest prices and hourly history', async () => {
    const source = new FakeSource({ takenAt: T0, auctions: listings({ 1: 500, 2: 1500 }) });
    const result = await ingest(prisma, source);

    expect(result).toMatchObject({ skipped: false, items: 2, tracked: 2, newItems: 2 });
    expect(await prisma.snapshot.count()).toBe(1);
    const latest = await prisma.latestPrice.findUniqueOrThrow({ where: { itemId: 1 } });
    expect(Number(latest.minPrice)).toBe(500);
    expect(Number(latest.quantity)).toBe(600);
    expect(await prisma.hourlyPrice.count()).toBe(2);
    expect((await prisma.item.findUniqueOrThrow({ where: { id: 2 } })).name).toBe('Silk Cloth');
  });

  it('does nothing when the same data arrives twice', async () => {
    const source = new FakeSource({ takenAt: T0, auctions: listings({ 1: 500 }) });
    await ingest(prisma, source);
    const second = await ingest(prisma, source);

    expect(second.skipped).toBe(true);
    expect(await prisma.snapshot.count()).toBe(1);
  });

  it('looks up item details only the first time an item is seen', async () => {
    const source = new FakeSource();
    await ingestSeries(source, [{ 1: 500 }, { 1: 510, 2: 900 }]);
    expect(source.itemLookups).toEqual([1, 2]);
  });

  it('keeps full history only for the most valuable items and followed ones', async () => {
    const source = new FakeSource({ takenAt: T0, auctions: listings({ 1: 100, 2: 5000, 3: 9000, 4: 10 }) });
    const user = await prisma.user.create({ data: { battlenetId: 'x', battletag: 'X#1' } });
    await prisma.watchedItem.create({ data: { userId: user.id, itemId: 4 } });

    await ingest(prisma, source, { trackedLimit: 2 });

    const tracked = (await prisma.hourlyPrice.findMany()).map((h) => h.itemId).sort();
    expect(tracked).toEqual([3, 4]);
    // Every item still gets a latest price, for listings and search.
    expect(await prisma.latestPrice.count()).toBe(4);
  });

  it('keeps a daily rollup with the low, high and average for each day', async () => {
    await ingestSeries(new FakeSource(), [{ 1: 500 }, { 1: 300 }, { 1: 700 }]);
    const day = await prisma.dailyPrice.findFirstOrThrow({ where: { itemId: 1 } });

    expect(Number(day.minPrice)).toBe(300);
    expect(Number(day.maxPrice)).toBe(700);
    expect(Number(day.avgMarketPrice)).toBe(500);
  });

  it('drops hourly rows past the retention period but keeps daily ones', async () => {
    const source = new FakeSource();
    await ingest(prisma, source, { snapshot: { takenAt: T0, auctions: listings({ 1: 500 }) } });
    await ingest(prisma, source, { snapshot: { takenAt: hoursAfter(24 * 20), auctions: listings({ 1: 600 }) }, retentionDays: 14 });

    expect(await prisma.snapshot.count()).toBe(1);
    expect(await prisma.hourlyPrice.count()).toBe(1);
    expect(await prisma.dailyPrice.count()).toBe(2);
  });

  it('does not let a late, older snapshot replace the latest prices', async () => {
    const source = new FakeSource();
    await ingest(prisma, source, { snapshot: { takenAt: hoursAfter(2), auctions: listings({ 1: 900 }) } });
    await ingest(prisma, source, { snapshot: { takenAt: hoursAfter(1), auctions: listings({ 1: 100 }) } });

    expect(Number((await prisma.latestPrice.findUniqueOrThrow({ where: { itemId: 1 } })).minPrice)).toBe(900);
  });
});

describe('price alerts', () => {
  async function alertFor(direction: 'BELOW' | 'ABOVE', price: number) {
    const user = await prisma.user.create({ data: { battlenetId: 'a', battletag: 'A#1' } });
    await prisma.alert.create({ data: { userId: user.id, itemId: 1, direction, price: BigInt(price) } });
    return user;
  }

  it('fires once when the price drops below the line, not on every snapshot', async () => {
    const user = await alertFor('BELOW', 400);
    await ingestSeries(new FakeSource(), [{ 1: 500 }, { 1: 350 }, { 1: 340 }, { 1: 330 }]);

    const notes = await prisma.notification.findMany({ where: { userId: user.id } });
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toBe('Copper Ore dropped to 3s 50c (your alert: below 4s).');
  });

  it('fires again after the price has gone back above the line and dropped again', async () => {
    const user = await alertFor('BELOW', 400);
    await ingestSeries(new FakeSource(), [{ 1: 350 }, { 1: 450 }, { 1: 390 }]);
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(2);
  });

  it('supports alerts for rising prices', async () => {
    const user = await alertFor('ABOVE', 1000);
    await ingestSeries(new FakeSource(), [{ 1: 900 }, { 1: 1200 }]);
    const [note] = await prisma.notification.findMany({ where: { userId: user.id } });
    expect(note.message).toContain('rose to 12s');
  });

  it('ignores paused alerts', async () => {
    const user = await alertFor('BELOW', 400);
    await prisma.alert.updateMany({ data: { active: false } });
    await ingestSeries(new FakeSource(), [{ 1: 100 }]);
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(0);
  });
});
