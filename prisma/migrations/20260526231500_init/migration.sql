-- CreateTable
CREATE TABLE "Game" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT,
    "filename" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Tier" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "TierItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "tierId" TEXT,
    "position" INTEGER NOT NULL,
    CONSTRAINT "TierItem_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TierItem_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "Tier" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Game_filename_key" ON "Game"("filename");

-- CreateIndex
CREATE INDEX "Tier_position_idx" ON "Tier"("position");

-- CreateIndex
CREATE UNIQUE INDEX "TierItem_gameId_key" ON "TierItem"("gameId");

-- CreateIndex
CREATE INDEX "TierItem_tierId_position_idx" ON "TierItem"("tierId", "position");
