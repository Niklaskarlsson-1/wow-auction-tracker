-- The median was easy to distort with stacks listed at absurd prices. It is replaced by a
-- market price (average of the cheapest 25% of units), so the columns are renamed.
ALTER TABLE "LatestPrice" RENAME COLUMN "medianPrice" TO "marketPrice";
ALTER TABLE "HourlyPrice" RENAME COLUMN "medianPrice" TO "marketPrice";
ALTER TABLE "DailyPrice" RENAME COLUMN "avgMedianPrice" TO "avgMarketPrice";
