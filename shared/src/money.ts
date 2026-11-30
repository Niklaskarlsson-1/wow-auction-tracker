/** WoW prices are counted in copper: 1 gold = 100 silver = 10,000 copper. */
export const COPPER_PER_SILVER = 100;
export const COPPER_PER_GOLD = 10_000;

export function splitCopper(copper: number) {
  const abs = Math.abs(Math.round(copper));
  return {
    sign: copper < 0 ? -1 : 1,
    gold: Math.floor(abs / COPPER_PER_GOLD),
    silver: Math.floor((abs % COPPER_PER_GOLD) / COPPER_PER_SILVER),
    copper: abs % COPPER_PER_SILVER,
  };
}

/**
 * Short, readable price: '1,234g 56s', '45s 10c' or '3c'.
 * Copper is only shown below one gold, where it still matters.
 */
export function formatGold(copper: number): string {
  const { sign, gold, silver, copper: c } = splitCopper(copper);
  const parts: string[] = [];
  if (gold) parts.push(`${gold.toLocaleString('en-US')}g`);
  if (silver) parts.push(`${silver}s`);
  if (!gold && (c || !silver)) parts.push(`${c}c`);
  return (sign < 0 ? '−' : '') + parts.join(' ');
}

/** Parses '12g 50s', '12.5' (gold) or '1250s' into copper. Returns null if it can't. */
export function parseGold(input: string): number | null {
  const text = input.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!text) return null;
  const plain = /^(\d+(?:[.,]\d+)?)$/.exec(text);
  if (plain) return Math.round(Number(plain[1].replace(',', '.')) * COPPER_PER_GOLD);
  let total = 0;
  let consumed = '';
  for (const m of text.matchAll(/(\d+)\s*([gsc])/g)) {
    total += Number(m[1]) * (m[2] === 'g' ? COPPER_PER_GOLD : m[2] === 's' ? COPPER_PER_SILVER : 1);
    consumed += m[0];
  }
  return consumed && consumed.replace(/\s/g, '') === text.replace(/\s/g, '') ? total : null;
}

/** Percentage change, rounded to one decimal. */
export function percentChange(from: number, to: number): number | null {
  if (!from) return null;
  return Math.round(((to - from) / from) * 1000) / 10;
}
