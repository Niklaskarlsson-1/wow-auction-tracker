-- CreateEnum
CREATE TYPE "AlertDirection" AS ENUM ('BELOW', 'ABOVE');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "battlenetId" TEXT NOT NULL,
    "battletag" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Item" (
    "id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "quality" TEXT NOT NULL,
    "icon" TEXT,
    "itemClass" TEXT NOT NULL DEFAULT '',
    "fetchedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Snapshot" (
    "id" SERIAL NOT NULL,
    "region" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "takenAt" TIMESTAMPTZ(3) NOT NULL,
    "auctionCount" INTEGER NOT NULL,
    "itemCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LatestPrice" (
    "itemId" INTEGER NOT NULL,
    "minPrice" BIGINT NOT NULL,
    "medianPrice" BIGINT NOT NULL,
    "quantity" BIGINT NOT NULL,
    "auctions" INTEGER NOT NULL,
    "marketValue" BIGINT NOT NULL,
    "takenAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "LatestPrice_pkey" PRIMARY KEY ("itemId")
);

-- CreateTable
CREATE TABLE "HourlyPrice" (
    "snapshotId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "takenAt" TIMESTAMPTZ(3) NOT NULL,
    "minPrice" BIGINT NOT NULL,
    "medianPrice" BIGINT NOT NULL,
    "quantity" BIGINT NOT NULL,

    CONSTRAINT "HourlyPrice_pkey" PRIMARY KEY ("snapshotId","itemId")
);

-- CreateTable
CREATE TABLE "DailyPrice" (
    "itemId" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "minPrice" BIGINT NOT NULL,
    "avgMedianPrice" BIGINT NOT NULL,
    "maxPrice" BIGINT NOT NULL,
    "avgQuantity" BIGINT NOT NULL,

    CONSTRAINT "DailyPrice_pkey" PRIMARY KEY ("itemId","day")
);

-- CreateTable
CREATE TABLE "WatchedItem" (
    "userId" TEXT NOT NULL,
    "itemId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatchedItem_pkey" PRIMARY KEY ("userId","itemId")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" INTEGER NOT NULL,
    "direction" "AlertDirection" NOT NULL,
    "price" BIGINT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "conditionMet" BOOLEAN NOT NULL DEFAULT false,
    "lastTriggeredAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "alertId" TEXT,
    "itemId" INTEGER NOT NULL,
    "message" TEXT NOT NULL,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Recipe" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "outputItemId" INTEGER NOT NULL,
    "outputQuantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeReagent" (
    "recipeId" TEXT NOT NULL,
    "itemId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "RecipeReagent_pkey" PRIMARY KEY ("recipeId","position")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_battlenetId_key" ON "User"("battlenetId");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Snapshot_region_takenAt_key" ON "Snapshot"("region", "takenAt");

-- CreateIndex
CREATE INDEX "LatestPrice_marketValue_idx" ON "LatestPrice"("marketValue" DESC);

-- CreateIndex
CREATE INDEX "HourlyPrice_itemId_takenAt_idx" ON "HourlyPrice"("itemId", "takenAt");

-- CreateIndex
CREATE INDEX "Alert_itemId_idx" ON "Alert"("itemId");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HourlyPrice" ADD CONSTRAINT "HourlyPrice_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "Snapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchedItem" ADD CONSTRAINT "WatchedItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "Alert"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeReagent" ADD CONSTRAINT "RecipeReagent_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
