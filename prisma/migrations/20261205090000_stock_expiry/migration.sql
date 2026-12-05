-- AlterTable
ALTER TABLE "Setting" ADD COLUMN     "expiryWarnDays" INTEGER NOT NULL DEFAULT 3;

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "shelfLifeDays" INTEGER;

-- CreateTable
CREATE TABLE "StockBatch" (
    "id" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "purchaseId" TEXT,
    "quantity" DECIMAL(12,3) NOT NULL,
    "expiresOn" DATE,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedReason" TEXT,
    "closedById" TEXT,

    CONSTRAINT "StockBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockBatch_inventoryItemId_receivedAt_idx" ON "StockBatch"("inventoryItemId", "receivedAt");

-- CreateIndex
CREATE INDEX "StockBatch_expiresOn_idx" ON "StockBatch"("expiresOn");

-- AddForeignKey
ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

