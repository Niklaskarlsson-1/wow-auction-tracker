import type { RawAuction } from './types.ts';

export interface ItemAggregate {
  itemId: number;
  minPrice: number;
  /**
   * What the item realistically costs: the average unit price of the cheapest 25% of
   * units. Unlike a median it ignores stacks parked at absurd prices that nobody buys.
   */
  marketPrice: number;
  quantity: number;
  auctions: number;
  /** marketPrice × units listed near it. Used to rank items; see marketValueOf. */
  marketValue: number;
}

/** Share of the cheapest units the market price is averaged over. */
export const MARKET_PRICE_SHARE = 0.25;
/** Units priced above this multiple of the market price don't count towards market value. */
export const NEAR_MARKET_FACTOR = 3;
/** Items with fewer listings than this have no market value (one seller is not a market). */
export const MIN_LISTINGS_FOR_VALUE = 3;

/** Listings above this multiple of the lowest price are treated as unrealistic and ignored for the market price. */
export const REALISTIC_FACTOR = 10;

/**
 * Average unit price of the cheapest 25% of realistic units, given listings sorted by
 * price. Realistic means within 10× the lowest price, so even an item where most units
 * are parked at absurd prices gets a sensible market price.
 */
function marketPriceOf(sorted: RawAuction[]): number {
  const ceiling = sorted[0].unitPrice * REALISTIC_FACTOR;
  const quantity = sorted.reduce((sum, a) => (a.unitPrice <= ceiling ? sum + a.quantity : sum), 0);
  const target = Math.max(1, Math.ceil(quantity * MARKET_PRICE_SHARE));
  let units = 0;
  let total = 0;
  for (const a of sorted) {
    const take = Math.min(a.quantity, target - units);
    units += take;
    total += take * a.unitPrice;
    if (units >= target) break;
  }
  return Math.round(total / units);
}

/**
 * How much gold sits in realistic listings: units within a few times the market price,
 * at the market price. Zero for items with too few listings, so a single overpriced
 * listing can't push a dead item to the top of the rankings.
 */
function marketValueOf(sorted: RawAuction[], marketPrice: number): number {
  if (sorted.length < MIN_LISTINGS_FOR_VALUE) return 0;
  const ceiling = marketPrice * NEAR_MARKET_FACTOR;
  const nearUnits = sorted.reduce((sum, a) => (a.unitPrice <= ceiling ? sum + a.quantity : sum), 0);
  return marketPrice * nearUnits;
}

/**
 * Turns a raw list of listings into one row per item. Pure, so it can be tested
 * without a database or the network.
 */
export function aggregate(auctions: RawAuction[]): Map<number, ItemAggregate> {
  const byItem = new Map<number, RawAuction[]>();
  for (const a of auctions) {
    if (a.quantity <= 0 || a.unitPrice <= 0) continue;
    const list = byItem.get(a.itemId);
    if (list) list.push(a);
    else byItem.set(a.itemId, [a]);
  }

  const result = new Map<number, ItemAggregate>();
  for (const [itemId, list] of byItem) {
    list.sort((a, b) => a.unitPrice - b.unitPrice);
    const quantity = list.reduce((sum, a) => sum + a.quantity, 0);
    const marketPrice = marketPriceOf(list);
    result.set(itemId, {
      itemId,
      minPrice: list[0].unitPrice,
      marketPrice,
      quantity,
      auctions: list.length,
      marketValue: marketValueOf(list, marketPrice),
    });
  }
  return result;
}

/**
 * Picks which items get full history: the ones with the most gold in realistic
 * listings, plus every item a user follows (watchlist, alerts, recipes) even if small.
 */
export function selectTracked(aggregates: Map<number, ItemAggregate>, pinned: Iterable<number>, limit: number): Set<number> {
  const tracked = new Set<number>();
  for (const id of pinned) if (aggregates.has(id)) tracked.add(id);
  const ranked = [...aggregates.values()].sort((a, b) => b.marketValue - a.marketValue);
  for (const row of ranked) {
    if (tracked.size >= limit) break;
    tracked.add(row.itemId);
  }
  return tracked;
}
