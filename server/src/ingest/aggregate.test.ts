import { describe, expect, it } from 'vitest';
import { aggregate, selectTracked } from './aggregate.ts';

describe('aggregate', () => {
  it('finds the minimum price, total quantity and number of listings', () => {
    const result = aggregate([
      { itemId: 1, quantity: 20, unitPrice: 500 },
      { itemId: 1, quantity: 5, unitPrice: 450 },
      { itemId: 2, quantity: 1, unitPrice: 99 },
    ]);
    expect(result.get(1)).toMatchObject({ minPrice: 450, quantity: 25, auctions: 2 });
    expect(result.get(2)).toMatchObject({ minPrice: 99, marketPrice: 99, quantity: 1, auctions: 1 });
  });

  it('uses the average of the cheapest 25% of units as the market price', () => {
    // 100 units: the cheapest 25 are 10 at 100 and 15 at 200 → (1000 + 3000) / 25 = 160.
    const result = aggregate([
      { itemId: 1, quantity: 10, unitPrice: 100 },
      { itemId: 1, quantity: 30, unitPrice: 200 },
      { itemId: 1, quantity: 60, unitPrice: 300 },
    ]);
    expect(result.get(1)?.marketPrice).toBe(160);
  });

  it('is not fooled by a big stack parked at an absurd price', () => {
    // Real market around 14g, plus 600 units listed at 9,999,999g that nobody buys.
    const result = aggregate([
      { itemId: 1, quantity: 10, unitPrice: 140_000 },
      { itemId: 1, quantity: 16, unitPrice: 150_000 },
      { itemId: 1, quantity: 600, unitPrice: 99_999_990_000 },
    ]);
    const flask = result.get(1)!;
    // Cheapest 25% of the 26 realistic units: 7 units, all at 14g.
    expect(flask.marketPrice).toBe(140_000);
    // Only the 26 realistic units count towards market value.
    expect(flask.marketValue).toBe(flask.marketPrice * 26);
  });

  it('gives no market value to items with fewer than three listings', () => {
    const result = aggregate([
      { itemId: 1, quantity: 100, unitPrice: 5_500_000_000 },
      { itemId: 2, quantity: 50, unitPrice: 100 },
      { itemId: 2, quantity: 50, unitPrice: 110 },
      { itemId: 2, quantity: 50, unitPrice: 120 },
    ]);
    expect(result.get(1)?.marketValue).toBe(0);
    expect(result.get(2)?.marketValue).toBeGreaterThan(0);
  });

  it('ignores broken listings', () => {
    const result = aggregate([
      { itemId: 1, quantity: 0, unitPrice: 10 },
      { itemId: 1, quantity: 3, unitPrice: 0 },
    ]);
    expect(result.size).toBe(0);
  });
});

describe('selectTracked', () => {
  const three = (id: number, price: number) => [0, 1, 2].map(() => ({ itemId: id, quantity: 10, unitPrice: price }));
  const aggregates = aggregate([...three(1, 1000), ...three(2, 500), ...three(3, 100), { itemId: 4, quantity: 1, unitPrice: 1 }]);

  it('takes the items with the most gold in realistic listings', () => {
    expect([...selectTracked(aggregates, [], 2)]).toEqual([1, 2]);
  });

  it('always includes items users follow', () => {
    expect([...selectTracked(aggregates, [4], 2)].sort()).toEqual([1, 4]);
  });

  it('skips followed items that have no listings right now', () => {
    expect(selectTracked(aggregates, [999], 10).has(999)).toBe(false);
  });
});
