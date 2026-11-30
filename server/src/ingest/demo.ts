import type { CommoditySnapshot, ItemInfo, MarketSource, RawAuction } from './types.ts';

/**
 * A fictional market used when no Blizzard credentials are configured, and in tests.
 * Item names are made up, so demo data is never mistaken for real prices. Prices
 * follow a slow trend, a daily rhythm (cheaper at night, dearer in the evening),
 * a weekend bump and some noise, which gives the charts and heatmap real patterns.
 * The same hour always produces the same market.
 */

interface DemoItem extends ItemInfo {
  basePrice: number;
  baseQuantity: number;
  /** Length of the slow trend cycle in days. */
  cycleDays: number;
}

const g = (gold: number) => Math.round(gold * 10_000);

const ITEMS: [string, string, string, number, number][] = [
  // name, class, quality, base price (gold), base quantity
  ['Emberleaf', 'Herb', 'COMMON', 12, 80_000],
  ['Frostbloom', 'Herb', 'COMMON', 18, 55_000],
  ['Duskroot', 'Herb', 'COMMON', 9, 120_000],
  ['Sunpetal', 'Herb', 'UNCOMMON', 34, 20_000],
  ['Gloomcap Spores', 'Herb', 'UNCOMMON', 27, 26_000],
  ['Ironvein Ore', 'Ore', 'COMMON', 15, 90_000],
  ['Starsilver Ore', 'Ore', 'UNCOMMON', 41, 18_000],
  ['Cinderstone Ore', 'Ore', 'COMMON', 11, 110_000],
  ['Voidglass Shard', 'Ore', 'RARE', 210, 2_500],
  ['Woven Mistcloth', 'Cloth', 'COMMON', 6, 150_000],
  ['Shimmering Silk', 'Cloth', 'UNCOMMON', 22, 30_000],
  ['Thickhide Leather', 'Leather', 'COMMON', 8, 95_000],
  ['Stormscale', 'Leather', 'UNCOMMON', 29, 21_000],
  ['Arcane Dust', 'Enchanting', 'COMMON', 4, 200_000],
  ['Radiant Essence', 'Enchanting', 'UNCOMMON', 55, 12_000],
  ['Prismatic Crystal', 'Enchanting', 'RARE', 380, 1_400],
  ['Flask of Steady Hands', 'Flask', 'UNCOMMON', 145, 6_000],
  ['Flask of the Tempest', 'Flask', 'UNCOMMON', 175, 5_200],
  ['Flask of Deep Focus', 'Flask', 'UNCOMMON', 160, 4_800],
  ['Potion of Swift Mending', 'Potion', 'COMMON', 38, 24_000],
  ['Potion of Raging Fire', 'Potion', 'COMMON', 52, 16_000],
  ['Elixir of Clear Sight', 'Potion', 'COMMON', 21, 19_000],
  ['Hearty Fish Stew', 'Food', 'COMMON', 16, 30_000],
  ['Spiced Boar Ribs', 'Food', 'COMMON', 24, 22_000],
  ['Feast of the Long Night', 'Food', 'UNCOMMON', 310, 900],
  ['Silverfin Snapper', 'Fish', 'COMMON', 7, 70_000],
  ['Glowing Eel', 'Fish', 'UNCOMMON', 19, 25_000],
  ['Cut Amberheart', 'Gem', 'RARE', 260, 1_800],
  ['Cut Seaglass Opal', 'Gem', 'RARE', 230, 2_100],
  ['Rough Gemstone', 'Gem', 'COMMON', 33, 14_000],
  ['Whetstone of Keen Edges', 'Reagent', 'COMMON', 13, 35_000],
  ['Alchemical Catalyst', 'Reagent', 'UNCOMMON', 64, 8_000],
  ['Enchanted Vellum', 'Reagent', 'COMMON', 2.5, 60_000],
  ['Spark of Creation', 'Reagent', 'EPIC', 2_400, 300],
];

export const DEMO_ITEMS: DemoItem[] = ITEMS.map(([name, itemClass, quality, gold, quantity], i) => ({
  id: 900_001 + i,
  name,
  itemClass,
  quality,
  icon: null,
  basePrice: g(gold),
  baseQuantity: quantity,
  cycleDays: 5 + ((i * 7) % 17),
}));

/** Deterministic pseudo-random number in [0, 1) from integers. */
function hash(...values: number[]): number {
  let h = 2166136261;
  for (const v of values) {
    h ^= v;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return ((h >>> 0) % 100_000) / 100_000;
}

/** Minimum price for a demo item at a given hour. Exported for tests. */
export function demoPrice(item: DemoItem, at: Date): number {
  const hours = Math.floor(at.getTime() / 3_600_000);
  const hourOfDay = at.getUTCHours();
  const weekday = at.getUTCDay();
  const trend = 1 + 0.18 * Math.sin((2 * Math.PI * hours) / (24 * item.cycleDays) + item.id);
  // Lowest around 04:00 UTC, highest around 19:00 UTC, when most players are online.
  const daily = 1 + 0.07 * Math.sin((2 * Math.PI * (hourOfDay - 13)) / 24);
  const weekend = weekday === 0 || weekday === 6 ? 1.05 : 1;
  const noise = 1 + 0.06 * (hash(item.id, hours) - 0.5);
  return Math.max(1, Math.round(item.basePrice * trend * daily * weekend * noise));
}

export class DemoSource implements MarketSource {
  readonly name = 'demo' as const;
  readonly region = 'demo';

  constructor(private now: () => Date = () => new Date()) {}

  /** The market as it looked at a given time. Used to backfill history. */
  snapshotAt(at: Date): CommoditySnapshot {
    const takenAt = new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000);
    const hours = takenAt.getTime() / 3_600_000;
    const auctions: RawAuction[] = [];
    for (const item of DEMO_ITEMS) {
      const min = demoPrice(item, takenAt);
      const quantity = Math.round(item.baseQuantity * (0.75 + 0.5 * hash(item.id, hours, 7)));
      const listings = 6 + Math.floor(hash(item.id, hours, 3) * 14);
      let left = quantity;
      for (let i = 0; i < listings && left > 0; i++) {
        const share = i === listings - 1 ? left : Math.max(1, Math.round((quantity / listings) * (0.4 + hash(item.id, hours, i, 1) * 1.2)));
        const q = Math.min(left, share);
        left -= q;
        // The first listing sets the minimum; the rest climb up to about 30% above it.
        const markup = i === 0 ? 1 : 1 + (i / listings) * 0.3 * (0.5 + hash(item.id, hours, i, 2));
        auctions.push({ itemId: item.id, quantity: q, unitPrice: Math.round(min * markup) });
      }
    }
    return { takenAt, auctions };
  }

  async fetchCommodities(): Promise<CommoditySnapshot> {
    return this.snapshotAt(this.now());
  }

  async fetchItem(id: number): Promise<ItemInfo | null> {
    const item = DEMO_ITEMS.find((i) => i.id === id);
    return item ? { id: item.id, name: item.name, quality: item.quality, icon: null, itemClass: item.itemClass } : null;
  }
}
