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
