import type { PrismaClient } from '@prisma/client';
import {
  percentChange,
  RANGES,
  type HeatCell,
  type ItemDetails,
  type ItemSummary,
  type MarketOverview,
  type MarketRow,
  type PricePoint,
  type Range,
} from '@ah/shared';
import { notFound } from './errors.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type ItemRow = { id: number; name: string; quality: string; icon: string | null; itemClass: string };

export const toSummary = (i: ItemRow): ItemSummary => ({ id: i.id, name: i.name, quality: i.quality, icon: i.icon, itemClass: i.itemClass });

interface CachedMarket {
  takenAt: number;
  rows: MarketRow[];
  value: Map<number, number>;
}

/**
 * Read side of the market. The full list of rows is rebuilt once per snapshot
 * (about once an hour) and kept in memory, so listings and search stay fast.
 */
export class MarketService {
  private cache: CachedMarket | null = null;

  constructor(private prisma: PrismaClient) {}

  async latestTakenAt(): Promise<Date | null> {
    const row = await this.prisma.latestPrice.findFirst({ orderBy: { takenAt: 'desc' }, select: { takenAt: true } });
    return row?.takenAt ?? null;
  }

  /** Every item with details and a current price, with 24h change of the market price and a 7-day sparkline. */
  async rows(): Promise<CachedMarket> {
    const latestAt = await this.latestTakenAt();
    if (!latestAt) return { takenAt: 0, rows: [], value: new Map() };
    if (this.cache?.takenAt === latestAt.getTime()) return this.cache;

    const [items, latest] = await Promise.all([this.prisma.item.findMany(), this.prisma.latestPrice.findMany()]);
    const prices = new Map(latest.map((l) => [l.itemId, l]));

    // The snapshot closest to 24 hours before the latest one. Fetches come at uneven times,
    // so anything within six hours of that counts.
    const target = latestAt.getTime() - DAY;
    const around = await this.prisma.snapshot.findMany({
      where: { takenAt: { gte: new Date(target - 6 * HOUR), lte: new Date(target + 6 * HOUR) } },
      select: { id: true, takenAt: true },
    });
    const distance = (s: { takenAt: Date }) => Math.abs(s.takenAt.getTime() - target);
    const dayAgo = around.sort((a, b) => distance(a) - distance(b))[0];
    const before = dayAgo
      ? new Map((await this.prisma.hourlyPrice.findMany({ where: { snapshotId: dayAgo.id } })).map((h) => [h.itemId, Number(h.marketPrice)]))
      : new Map<number, number>();

    const sparkStart = new Date(Math.floor(latestAt.getTime() / DAY) * DAY - 6 * DAY);
    const spark = new Map<number, number[]>();
    for (const d of await this.prisma.dailyPrice.findMany({ where: { day: { gte: sparkStart } }, orderBy: { day: 'asc' } })) {
      const list = spark.get(d.itemId) ?? [];
      list.push(Number(d.minPrice));
      spark.set(d.itemId, list);
    }

    const rows: MarketRow[] = [];
    const value = new Map<number, number>();
    for (const item of items) {
      const p = prices.get(item.id);
      if (!p) continue;
      const min = Number(p.minPrice);
      const old = before.get(item.id);
      rows.push({
        ...toSummary(item),
        minPrice: min,
        marketPrice: Number(p.marketPrice),
        quantity: Number(p.quantity),
        change24h: old ? percentChange(old, Number(p.marketPrice)) : null,
        sparkline: spark.get(item.id) ?? [],
      });
      value.set(item.id, Number(p.marketValue));
    }
    this.cache = { takenAt: latestAt.getTime(), rows, value };
    return this.cache;
  }

  async list(q: { q?: string; sort: 'value' | 'price' | 'change' | 'quantity' | 'name'; limit: number; offset: number }) {
    const { rows, value } = await this.rows();
    const needle = q.q?.toLowerCase();
    const filtered = needle ? rows.filter((r) => r.name.toLowerCase().includes(needle)) : rows;
    const sorters: Record<typeof q.sort, (a: MarketRow, b: MarketRow) => number> = {
      value: (a, b) => (value.get(b.id) ?? 0) - (value.get(a.id) ?? 0),
      price: (a, b) => b.minPrice - a.minPrice,
      change: (a, b) => (b.change24h ?? -Infinity) - (a.change24h ?? -Infinity),
      quantity: (a, b) => b.quantity - a.quantity,
      name: (a, b) => a.name.localeCompare(b.name),
    };
    const sorted = [...filtered].sort(sorters[q.sort]);
    return { rows: sorted.slice(q.offset, q.offset + q.limit), total: sorted.length };
  }

  async overview(): Promise<MarketOverview> {
    const { rows, takenAt } = await this.rows();
    const latest = takenAt ? await this.prisma.snapshot.findFirst({ orderBy: { takenAt: 'desc' } }) : null;
    // Movers compare market prices and need real volume, so one odd listing doesn't top the list.
    const liquid = rows.filter((r) => r.change24h !== null && r.quantity >= 100);
    const byChange = [...liquid].sort((a, b) => b.change24h! - a.change24h!);
    return {
      snapshotAt: takenAt ? new Date(takenAt).toISOString() : null,
      source: latest?.source === 'blizzard' ? 'blizzard' : 'demo',
      itemCount: latest?.itemCount ?? 0,
      totalQuantity: rows.reduce((sum, r) => sum + r.quantity, 0),
      gainers: byChange.filter((r) => r.change24h! > 0).slice(0, 5),
      losers: byChange.filter((r) => r.change24h! < 0).reverse().slice(0, 5),
    };
  }

  async item(id: number, userId?: string): Promise<ItemDetails> {
    const item = await this.prisma.item.findUnique({ where: { id } });
    if (!item) throw notFound('That item is not tracked.');
    const [latest, watched] = await Promise.all([
      this.prisma.latestPrice.findUnique({ where: { itemId: id } }),
      userId ? this.prisma.watchedItem.findUnique({ where: { userId_itemId: { userId, itemId: id } } }) : null,
    ]);
    const ref = latest?.takenAt ?? (await this.latestTakenAt()) ?? new Date();
    const [week, month] = await Promise.all([
      this.prisma.hourlyPrice.aggregate({ where: { itemId: id, takenAt: { gte: new Date(ref.getTime() - 7 * DAY) } }, _avg: { minPrice: true } }),
      this.prisma.dailyPrice.aggregate({
        where: { itemId: id, day: { gte: new Date(ref.getTime() - 30 * DAY) } },
        _min: { minPrice: true },
        _max: { maxPrice: true },
      }),
    ]);
    const row = (await this.rows()).rows.find((r) => r.id === id);
    return {
      item: toSummary(item),
      current: latest
        ? {
            minPrice: Number(latest.minPrice),
            marketPrice: Number(latest.marketPrice),
            quantity: Number(latest.quantity),
            auctions: latest.auctions,
            snapshotAt: latest.takenAt.toISOString(),
          }
        : null,
      stats: {
        avg7d: week._avg.minPrice !== null ? Math.round(Number(week._avg.minPrice)) : null,
        low30d: month._min.minPrice !== null ? Number(month._min.minPrice) : null,
        high30d: month._max.maxPrice !== null ? Number(month._max.maxPrice) : null,
        change24h: row?.change24h ?? null,
      },
      watched: Boolean(watched),
    };
  }

  /** Hourly points for up to 7 days, daily points beyond that. */
  async history(id: number, range: Range): Promise<PricePoint[]> {
    const ref = (await this.latestTakenAt()) ?? new Date();
    const days = RANGES[range];
    if (days <= 7) {
      const rows = await this.prisma.hourlyPrice.findMany({
        where: { itemId: id, takenAt: { gt: new Date(ref.getTime() - days * DAY) } },
        orderBy: { takenAt: 'asc' },
      });
      return rows.map((r) => ({ t: r.takenAt.toISOString(), min: Number(r.minPrice), market: Number(r.marketPrice), quantity: Number(r.quantity) }));
    }
    const rows = await this.prisma.dailyPrice.findMany({
      where: { itemId: id, day: { gt: new Date(ref.getTime() - days * DAY) } },
      orderBy: { day: 'asc' },
    });
    return rows.map((r) => ({ t: r.day.toISOString(), min: Number(r.minPrice), market: Number(r.avgMarketPrice), quantity: Number(r.avgQuantity) }));
  }

  /** Average minimum price per weekday and hour (UTC) over the stored hourly history. */
  async heatmap(id: number): Promise<HeatCell[]> {
    const rows = await this.prisma.$queryRaw<{ weekday: number; hour: number; avg: bigint }[]>`
      SELECT EXTRACT(ISODOW FROM "takenAt" AT TIME ZONE 'UTC')::int AS weekday,
             EXTRACT(HOUR FROM "takenAt" AT TIME ZONE 'UTC')::int AS hour,
             ROUND(AVG("minPrice"))::bigint AS avg
      FROM "HourlyPrice"
      WHERE "itemId" = ${id}
      GROUP BY 1, 2
      ORDER BY 1, 2`;
    return rows.map((r) => ({ weekday: r.weekday, hour: r.hour, avgMin: Number(r.avg) }));
  }

  async summaries(ids: number[]): Promise<Map<number, ItemSummary>> {
    const items = await this.prisma.item.findMany({ where: { id: { in: ids } } });
    return new Map(items.map((i) => [i.id, toSummary(i)]));
  }

  async minPrices(ids: number[]): Promise<Map<number, number>> {
    const rows = await this.prisma.latestPrice.findMany({ where: { itemId: { in: ids } }, select: { itemId: true, minPrice: true } });
    return new Map(rows.map((r) => [r.itemId, Number(r.minPrice)]));
  }
}
