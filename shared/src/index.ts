import { z } from 'zod';

export * from './money.ts';

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export const MARKET_RULES = {
  /** How many items get full price history. The rest only appear in the latest snapshot. */
  trackedItems: 1000,
  /** Hourly history is kept this long; after that only one value per day remains. */
  hourlyRetentionDays: 14,
  /** The auction house cut taken on every sale. */
  auctionHouseCut: 0.05,
  maxAlertsPerUser: 25,
  maxRecipesPerUser: 25,
  maxReagentsPerRecipe: 12,
} as const;

export const RANGES = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 } as const;
export type Range = keyof typeof RANGES;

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
  /** Change in minimum price versus 24 hours ago, in percent. null without history. */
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
export interface HeatCell {
  weekday: number;
  hour: number;
  avgMin: number;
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

// ---------------------------------------------------------------------------
// Validation (shared by forms and the API)
// ---------------------------------------------------------------------------

const itemId = z.coerce.number({ message: 'Choose an item.' }).int().positive('Choose an item.');

export const alertSchema = z.object({
  itemId,
  direction: z.enum(['BELOW', 'ABOVE']),
  price: z.coerce.number().int('Enter the price in copper.').positive('The price must be above zero.').max(1e13),
});
export type AlertInput = z.input<typeof alertSchema>;

export const recipeSchema = z.object({
  name: z.string().trim().min(2, 'Give the recipe a name.').max(60, 'The name is too long.'),
  outputItemId: itemId,
  outputQuantity: z.coerce.number().int().min(1, 'At least 1.').max(1000),
  reagents: z
    .array(z.object({ itemId, quantity: z.coerce.number().int().min(1, 'At least 1.').max(10_000) }))
    .min(1, 'Add at least one reagent.')
    .max(MARKET_RULES.maxReagentsPerRecipe, `At most ${MARKET_RULES.maxReagentsPerRecipe} reagents.`),
});
export type RecipeInput = z.input<typeof recipeSchema>;

export const marketQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  sort: z.enum(['value', 'price', 'change', 'quantity', 'name']).default('value'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    out[key] ??= issue.message;
  }
  return out;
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
