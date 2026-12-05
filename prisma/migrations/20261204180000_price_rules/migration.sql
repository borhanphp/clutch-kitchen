-- CreateEnum
CREATE TYPE "PriceRuleType" AS ENUM ('PERCENT', 'FIXED_PRICE');

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "regularPrice" DECIMAL(10,2),
ADD COLUMN     "specialName" TEXT;

-- CreateTable
CREATE TABLE "PriceRule" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "days" INTEGER[],
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "startsOn" DATE,
    "endsOn" DATE,
    "type" "PriceRuleType" NOT NULL DEFAULT 'PERCENT',
    "percentOff" DECIMAL(5,2),
    "allItems" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PriceRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceRuleTarget" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "categoryId" TEXT,
    "menuItemId" TEXT,
    "price" DECIMAL(10,2),

    CONSTRAINT "PriceRuleTarget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PriceRuleTarget_ruleId_idx" ON "PriceRuleTarget"("ruleId");

-- CreateIndex
CREATE INDEX "PriceRuleTarget_menuItemId_idx" ON "PriceRuleTarget"("menuItemId");

-- CreateIndex
CREATE INDEX "PriceRuleTarget_categoryId_idx" ON "PriceRuleTarget"("categoryId");

-- AddForeignKey
ALTER TABLE "PriceRuleTarget" ADD CONSTRAINT "PriceRuleTarget_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "PriceRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceRuleTarget" ADD CONSTRAINT "PriceRuleTarget_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceRuleTarget" ADD CONSTRAINT "PriceRuleTarget_menuItemId_fkey" FOREIGN KEY ("menuItemId") REFERENCES "MenuItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

