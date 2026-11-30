import { describe, expect, it } from 'vitest';
import { formatGold, parseGold, percentChange, splitCopper } from './money.ts';
import { recipeProfit } from './index.ts';

describe('formatGold', () => {
  it('shows gold and silver for large amounts', () => {
    expect(formatGold(12_345_600)).toBe('1,234g 56s');
    expect(formatGold(10_000)).toBe('1g');
    expect(formatGold(2_000_050)).toBe('200g');
  });

  it('shows silver and copper below one gold', () => {
    expect(formatGold(4510)).toBe('45s 10c');
    expect(formatGold(4500)).toBe('45s');
    expect(formatGold(3)).toBe('3c');
    expect(formatGold(0)).toBe('0c');
  });

  it('shows negative amounts, such as a loss', () => {
    expect(formatGold(-25_000)).toBe('−2g 50s');
  });
});

describe('parseGold', () => {
  it('parses gold, silver and copper', () => {
    expect(parseGold('12g 50s')).toBe(125_000);
    expect(parseGold('3g5c')).toBe(30_005);
    expect(parseGold('99s')).toBe(9_900);
  });

  it('treats a plain number as gold', () => {
    expect(parseGold('12.5')).toBe(125_000);
    expect(parseGold('12,5')).toBe(125_000);
  });

  it('rejects text it does not understand', () => {
    expect(parseGold('')).toBeNull();
    expect(parseGold('twelve gold')).toBeNull();
    expect(parseGold('12g x')).toBeNull();
  });
});

describe('helpers', () => {
  it('splits copper into coins', () => {
    expect(splitCopper(1_234_567)).toEqual({ sign: 1, gold: 123, silver: 45, copper: 67 });
  });

  it('calculates percentage change', () => {
    expect(percentChange(200, 250)).toBe(25);
    expect(percentChange(300, 200)).toBe(-33.3);
    expect(percentChange(0, 10)).toBeNull();
  });

  it('calculates recipe profit after the auction house cut', () => {
    // 2 × 100g = 200g, minus 5% = 190g. Reagents: 3 × 20g + 1 × 50g = 110g.
    const result = recipeProfit(1_000_000, 2, [
      { unitPrice: 200_000, quantity: 3 },
      { unitPrice: 500_000, quantity: 1 },
    ]);
    expect(result).toEqual({ cost: 1_100_000, revenue: 1_900_000, profit: 800_000 });
  });

  it('returns no result when a price is missing', () => {
    expect(recipeProfit(100, 1, [{ unitPrice: null, quantity: 1 }]).profit).toBeNull();
  });
});
