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
    expect(result.get(2)).toMatchObject({ minPrice: 99, medianPrice: 99, quantity: 1, auctions: 1 });
  });

  it('weights the median by quantity, not by number of listings', () => {
    // 3 cheap single units, but 100 units at 1000: most of the market is at 1000.
    const result = aggregate([
      { itemId: 1, quantity: 1, unitPrice: 10 },
      { itemId: 1, quantity: 1, unitPrice: 11 },
      { itemId: 1, quantity: 1, unitPrice: 12 },
      { itemId: 1, quantity: 100, unitPrice: 1000 },
    ]);
    expect(result.get(1)?.medianPrice).toBe(1000);
    expect(result.get(1)?.marketValue).toBe(103_000);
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
  const aggregates = aggregate([
    { itemId: 1, quantity: 10, unitPrice: 1000 },
    { itemId: 2, quantity: 10, unitPrice: 500 },
    { itemId: 3, quantity: 10, unitPrice: 100 },
    { itemId: 4, quantity: 1, unitPrice: 1 },
  ]);

  it('takes the items with the most gold listed', () => {
    expect([...selectTracked(aggregates, [], 2)]).toEqual([1, 2]);
  });

  it('always includes items users follow', () => {
    expect([...selectTracked(aggregates, [4], 2)].sort()).toEqual([1, 4]);
  });

  it('skips followed items that have no listings right now', () => {
    expect(selectTracked(aggregates, [999], 10).has(999)).toBe(false);
  });
});
