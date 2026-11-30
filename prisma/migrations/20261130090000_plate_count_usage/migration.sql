-- CreateEnum
CREATE TYPE "StockDeductionMode" AS ENUM ('POS', 'MANUAL');

-- AlterEnum
ALTER TYPE "MovementType" ADD VALUE 'USAGE';

-- AlterTable
ALTER TABLE "Setting" ADD COLUMN     "stockDeductionMode" "StockDeductionMode" NOT NULL DEFAULT 'POS';

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "usageLogId" TEXT;

-- CreateTable
CREATE TABLE "UsageLog" (
    "id" TEXT NOT NULL,
    "menuItemId" TEXT,
    "name" TEXT NOT NULL,
    "plates" INTEGER NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "reversedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UsageLog_createdAt_idx" ON "UsageLog"("createdAt");

-- CreateIndex
CREATE INDEX "UsageLog_menuItemId_createdAt_idx" ON "UsageLog"("menuItemId", "createdAt");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_usageLogId_fkey" FOREIGN KEY ("usageLogId") REFERENCES "UsageLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageLog" ADD CONSTRAINT "UsageLog_menuItemId_fkey" FOREIGN KEY ("menuItemId") REFERENCES "MenuItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageLog" ADD CONSTRAINT "UsageLog_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

