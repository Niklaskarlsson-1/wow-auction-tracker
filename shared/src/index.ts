import { MARKET_RULES } from './rules.ts';

export * from './money.ts';
export * from './rules.ts';
export * from './validation.ts';

// ---------------------------------------------------------------------------
// API payloads. Prices are in copper (1 gold = 100 silver = 10,000 copper).
// ---------------------------------------------------------------------------

export interface User {
  id: string;
  battletag: string;
}

export interface ItemSummary {
  id: number;
  name: string;
  /** POOR, COMMON, UNCOMMON, RARE, EPIC, LEGENDARY … */
  quality: string;
  icon: string | null;
  itemClass: string;
}

export interface MarketRow extends ItemSummary {
  minPrice: number;
  marketPrice: number;
  quantity: number;
  /** Change in market price versus 24 hours ago, in percent. null unless the item was well traded both then and now. */
  change24h: number | null;
  /** Minimum price over the last 7 days, one value per day, oldest first. */
  sparkline: number[];
}

export interface MarketPage {
  rows: MarketRow[];
  total: number;
}

export interface MarketOverview {
  snapshotAt: string | null;
  source: 'blizzard' | 'demo';
  itemCount: number;
  totalQuantity: number;
  gainers: MarketRow[];
  losers: MarketRow[];
}

export interface PricePoint {
  /** ISO timestamp. */
  t: string;
  min: number;
  market: number;
  quantity: number;
}

/** Average minimum price per weekday (1 = Monday) and hour (UTC), for "best time to buy". */
export interface HourPrice {
  weekday: number;
  hour: number;
  avgMin: number;
  /** How many price checks the average is based on. */
  count: number;
}

export interface ItemDetails {
  item: ItemSummary;
  current: { minPrice: number; marketPrice: number; quantity: number; auctions: number; snapshotAt: string } | null;
  stats: { avg7d: number | null; low30d: number | null; high30d: number | null; change24h: number | null };
  watched: boolean;
}

export interface Alert {
  id: string;
  item: ItemSummary;
  direction: 'BELOW' | 'ABOVE';
  price: number;
  active: boolean;
  lastTriggeredAt: string | null;
  currentPrice: number | null;
}

export interface Notification {
  id: string;
  message: string;
  itemId: number;
  createdAt: string;
  read: boolean;
}

export interface Reagent {
  item: ItemSummary;
  quantity: number;
  unitPrice: number | null;
}

export interface Recipe {
  id: string;
  name: string;
  output: ItemSummary;
  outputQuantity: number;
  outputPrice: number | null;
  reagents: Reagent[];
  /** Calculated from the latest prices. null if any price is missing. */
  cost: number | null;
  revenue: number | null;
  profit: number | null;
}

export interface ApiErrorBody {
  error: string;
  fields?: Record<string, string>;
}

/** Profit for a recipe: revenue after the auction house cut, minus the cost of the reagents. */
export function recipeProfit(
  outputPrice: number | null,
  outputQuantity: number,
  reagents: { unitPrice: number | null; quantity: number }[]
) {
  if (outputPrice === null || reagents.some((r) => r.unitPrice === null)) return { cost: null, revenue: null, profit: null };
  const cost = reagents.reduce((sum, r) => sum + r.unitPrice! * r.quantity, 0);
  const revenue = Math.floor(outputPrice * outputQuantity * (1 - MARKET_RULES.auctionHouseCut));
  return { cost, revenue, profit: revenue - cost };
}
