import type { RawAuction } from './types.ts';

export interface ItemAggregate {
  itemId: number;
  minPrice: number;
  /** Median unit price weighted by quantity: half of all units are listed at or below this price. */
  medianPrice: number;
  quantity: number;
  auctions: number;
  /** medianPrice × quantity: how much gold is listed for this item. Used to rank items. */
  marketValue: number;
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
    const half = quantity / 2;
    let seen = 0;
    let medianPrice = list[list.length - 1].unitPrice;
    for (const a of list) {
      seen += a.quantity;
      if (seen >= half) {
        medianPrice = a.unitPrice;
        break;
      }
    }
    result.set(itemId, {
      itemId,
      minPrice: list[0].unitPrice,
      medianPrice,
      quantity,
      auctions: list.length,
      marketValue: medianPrice * quantity,
    });
  }
  return result;
}

/**
 * Picks which items get full history: the ones with the most gold listed, plus
 * every item a user follows (watchlist, alerts, recipes) even if it is small.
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
