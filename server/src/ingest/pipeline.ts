import type { PrismaClient } from '@prisma/client';
import { formatGold, MARKET_RULES } from '@ah/shared';
import { aggregate, selectTracked, type ItemAggregate } from './aggregate.ts';
import { mapLimit } from './blizzard.ts';
import type { CommoditySnapshot, MarketSource } from './types.ts';

export interface IngestOptions {
  trackedLimit?: number;
  retentionDays?: number;
  /** Use this snapshot instead of fetching one (used to backfill demo history). */
  snapshot?: CommoditySnapshot;
  log?: (message: string) => void;
}

export interface IngestResult {
  skipped: boolean;
  takenAt: Date;
  items: number;
  tracked: number;
  newItems: number;
  notifications: number;
}

const DAY = 86_400_000;

/**
 * Fetches the commodity auction house once and stores it:
 *   1. aggregate all listings into one row per item,
 *   2. fetch names and icons for items seen for the first time,
 *   3. store the snapshot, the latest prices and hourly history for tracked items,
 *   4. update the daily rollup and drop hourly rows past the retention period,
 *   5. fire price alerts whose condition just became true.
 * Running it twice for the same data does nothing the second time.
 */
export async function ingest(prisma: PrismaClient, source: MarketSource, opts: IngestOptions = {}): Promise<IngestResult> {
  const log = opts.log ?? (() => {});
  const snap = opts.snapshot ?? (await source.fetchCommodities());
  const takenAt = snap.takenAt;

  const existing = await prisma.snapshot.findUnique({ where: { region_takenAt: { region: source.region, takenAt } } });
  if (existing) {
    log(`Snapshot from ${takenAt.toISOString()} is already stored.`);
    return { skipped: true, takenAt, items: existing.itemCount, tracked: 0, newItems: 0, notifications: 0 };
  }

  const aggregates = aggregate(snap.auctions);
  const tracked = selectTracked(aggregates, await followedItemIds(prisma), opts.trackedLimit ?? MARKET_RULES.trackedItems);
  const newItems = await fetchMissingItems(prisma, source, [...tracked], log);

  await prisma.$transaction(
    async (tx) => {
      const snapshot = await tx.snapshot.create({
        data: { region: source.region, source: source.name, takenAt, auctionCount: snap.auctions.length, itemCount: aggregates.size },
      });

      // Replace the latest prices only if this snapshot is the newest one, in case an older one arrives late.
      const newest = await tx.latestPrice.findFirst({ orderBy: { takenAt: 'desc' }, select: { takenAt: true } });
      if (!newest || newest.takenAt <= takenAt) {
        await tx.latestPrice.deleteMany();
        await tx.latestPrice.createMany({ data: [...aggregates.values()].map((a) => latestRow(a, takenAt)) });
      }

      await tx.hourlyPrice.createMany({
        data: [...tracked].map((id) => {
          const a = aggregates.get(id)!;
          return {
            snapshotId: snapshot.id,
            itemId: id,
            takenAt,
            minPrice: BigInt(a.minPrice),
            marketPrice: BigInt(a.marketPrice),
            quantity: BigInt(a.quantity),
          };
        }),
      });

      // Recalculate the daily rollup for this snapshot's day (UTC) from its hourly rows.
      const dayStart = new Date(Math.floor(takenAt.getTime() / DAY) * DAY);
      await tx.$executeRaw`
        INSERT INTO "DailyPrice" ("itemId", "day", "minPrice", "avgMarketPrice", "maxPrice", "avgQuantity")
        SELECT "itemId", ${dayStart}::date, MIN("minPrice"), ROUND(AVG("marketPrice"))::bigint, MAX("minPrice"), ROUND(AVG("quantity"))::bigint
        FROM "HourlyPrice"
        WHERE "takenAt" >= ${dayStart} AND "takenAt" < ${new Date(dayStart.getTime() + DAY)}
        GROUP BY "itemId"
        ON CONFLICT ("itemId", "day") DO UPDATE SET
          "minPrice" = EXCLUDED."minPrice",
          "avgMarketPrice" = EXCLUDED."avgMarketPrice",
          "maxPrice" = EXCLUDED."maxPrice",
          "avgQuantity" = EXCLUDED."avgQuantity"`;

      // Old snapshots go, and their hourly rows with them. The daily rollup stays.
      const cutoff = new Date(takenAt.getTime() - (opts.retentionDays ?? MARKET_RULES.hourlyRetentionDays) * DAY);
      await tx.snapshot.deleteMany({ where: { region: source.region, takenAt: { lt: cutoff } } });
    },
    { timeout: 120_000, maxWait: 10_000 }
  );

  const notifications = await evaluateAlerts(prisma, aggregates);
  log(`Stored ${aggregates.size} items (${tracked.size} tracked, ${newItems} new) from ${takenAt.toISOString()}.`);
  return { skipped: false, takenAt, items: aggregates.size, tracked: tracked.size, newItems, notifications };
}

function latestRow(a: ItemAggregate, takenAt: Date) {
  return {
    itemId: a.itemId,
    minPrice: BigInt(a.minPrice),
    marketPrice: BigInt(a.marketPrice),
    quantity: BigInt(a.quantity),
    auctions: a.auctions,
    marketValue: BigInt(a.marketValue),
    takenAt,
  };
}

/** Every item some user follows: on a watchlist, in an active alert or in a recipe. */
async function followedItemIds(prisma: PrismaClient): Promise<Set<number>> {
  const [watched, alerts, reagents, outputs] = await Promise.all([
    prisma.watchedItem.findMany({ select: { itemId: true }, distinct: ['itemId'] }),
    prisma.alert.findMany({ where: { active: true }, select: { itemId: true }, distinct: ['itemId'] }),
    prisma.recipeReagent.findMany({ select: { itemId: true }, distinct: ['itemId'] }),
    prisma.recipe.findMany({ select: { outputItemId: true }, distinct: ['outputItemId'] }),
  ]);
  return new Set([...watched, ...alerts, ...reagents].map((r) => r.itemId).concat(outputs.map((r) => r.outputItemId)));
}

/** Fetches names and icons for items we haven't seen before, a few at a time to stay under the rate limit. */
async function fetchMissingItems(prisma: PrismaClient, source: MarketSource, ids: number[], log: (m: string) => void) {
  const known = new Set((await prisma.item.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((i) => i.id));
  const missing = ids.filter((id) => !known.has(id));
  if (missing.length === 0) return 0;
  log(`Fetching details for ${missing.length} new items…`);
  const infos = await mapLimit(missing, 4, async (id) => {
    try {
      return (await source.fetchItem(id)) ?? { id, name: `Item ${id}`, quality: 'COMMON', icon: null, itemClass: '' };
    } catch (err) {
      log(`Could not fetch item ${id}: ${(err as Error).message}`);
      return null;
    }
  });
  const rows = infos.filter((i) => i !== null);
  await prisma.item.createMany({ data: rows, skipDuplicates: true });
  return rows.length;
}

/**
 * Fires each active alert once when its condition becomes true (the price crosses
 * the line), not on every snapshot while the price stays on the other side.
 */
export async function evaluateAlerts(prisma: PrismaClient, aggregates: Map<number, ItemAggregate>): Promise<number> {
  const alerts = await prisma.alert.findMany({ where: { active: true, itemId: { in: [...aggregates.keys()] } } });
  if (alerts.length === 0) return 0;
  const items = new Map((await prisma.item.findMany({ where: { id: { in: alerts.map((a) => a.itemId) } } })).map((i) => [i.id, i.name]));

  let fired = 0;
  for (const alert of alerts) {
    const price = aggregates.get(alert.itemId)!.minPrice;
    const target = Number(alert.price);
    const met = alert.direction === 'BELOW' ? price <= target : price >= target;
    if (met === alert.conditionMet) continue;

    if (met) {
      const name = items.get(alert.itemId) ?? `Item ${alert.itemId}`;
      const word = alert.direction === 'BELOW' ? 'dropped to' : 'rose to';
      await prisma.$transaction([
        prisma.notification.create({
          data: {
            userId: alert.userId,
            alertId: alert.id,
            itemId: alert.itemId,
            message: `${name} ${word} ${formatGold(price)} (your alert: ${alert.direction === 'BELOW' ? 'below' : 'above'} ${formatGold(target)}).`,
          },
        }),
        prisma.alert.update({ where: { id: alert.id }, data: { conditionMet: true, lastTriggeredAt: new Date() } }),
      ]);
      fired++;
    } else {
      await prisma.alert.update({ where: { id: alert.id }, data: { conditionMet: false } });
    }
  }
  return fired;
}
