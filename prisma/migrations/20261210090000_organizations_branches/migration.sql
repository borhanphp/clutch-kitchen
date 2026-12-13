-- Multi-tenant SaaS: organizations, branches and per-branch stock.
-- Existing data moves into organization "org_main" (slug "main") and its branch "branch_main".

-- CreateEnum
CREATE TYPE "Plan" AS ENUM ('BASIC', 'STANDARD', 'PREMIUM');

-- CreateEnum
CREATE TYPE "OrderSource" AS ENUM ('POS', 'STOREFRONT');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('ISSUED', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('SENT', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OrgStatus" AS ENUM ('TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "MovementType" ADD VALUE 'TRANSFER_OUT';
ALTER TYPE "MovementType" ADD VALUE 'TRANSFER_IN';

-- DropForeignKey
ALTER TABLE "Order" DROP CONSTRAINT "Order_createdById_fkey";

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "plan" "Plan" NOT NULL DEFAULT 'BASIC',
    "status" "OrgStatus" NOT NULL DEFAULT 'TRIAL',
    "paidUntil" TIMESTAMP(3),
    "installPaid" BOOLEAN NOT NULL DEFAULT false,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "extraBranchFee" DECIMAL(10,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Branch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "receiptFooter" TEXT,
    "acceptsOnline" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Domain" (
    "id" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT '',
    "verifiedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "verifyToken" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Domain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserBranch" (
    "organizationId" TEXT NOT NULL DEFAULT '',
    "userId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,

    CONSTRAINT "UserBranch_pkey" PRIMARY KEY ("userId","branchId")
);

-- CreateTable
CREATE TABLE "BranchStock" (
    "organizationId" TEXT NOT NULL DEFAULT '',
    "branchId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "unitCost" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BranchStock_pkey" PRIMARY KEY ("branchId","inventoryItemId")
);

-- CreateTable
CREATE TABLE "BranchMenuItem" (
    "organizationId" TEXT NOT NULL DEFAULT '',
    "branchId" TEXT NOT NULL,
    "menuItemId" TEXT NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "price" DECIMAL(10,2),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BranchMenuItem_pkey" PRIMARY KEY ("branchId","menuItemId")
);

-- CreateTable
CREATE TABLE "StockTransfer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT '',
    "number" INTEGER NOT NULL,
    "fromBranchId" TEXT NOT NULL,
    "toBranchId" TEXT NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'SENT',
    "note" TEXT,
    "sentById" TEXT NOT NULL,
    "receivedById" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "StockTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockTransferLine" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT '',
    "transferId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "quantity" DECIMAL(12,4) NOT NULL,
    "unitCost" DECIMAL(10,4) NOT NULL,
    "receivedQuantity" DECIMAL(12,4),

    CONSTRAINT "StockTransferLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "basicPrice" DECIMAL(10,2) NOT NULL DEFAULT 1500,
    "standardPrice" DECIMAL(10,2) NOT NULL DEFAULT 3000,
    "premiumPrice" DECIMAL(10,2) NOT NULL DEFAULT 6000,
    "extraBranchFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "installFee" DECIMAL(10,2) NOT NULL DEFAULT 10000,
    "extraBranchInstallFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "tier1Limit" INTEGER NOT NULL DEFAULT 500,
    "tier1Fee" DECIMAL(10,2) NOT NULL DEFAULT 10,
    "tier2Limit" INTEGER NOT NULL DEFAULT 1500,
    "tier2Fee" DECIMAL(10,2) NOT NULL DEFAULT 8,
    "tier3Fee" DECIMAL(10,2) NOT NULL DEFAULT 7,
    "dueDays" INTEGER NOT NULL DEFAULT 7,
    "graceDays" INTEGER NOT NULL DEFAULT 14,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "plan" "Plan" NOT NULL,
    "branchCount" INTEGER NOT NULL,
    "planFee" DECIMAL(10,2) NOT NULL,
    "extraBranchFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "installFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "onlineOrders" INTEGER NOT NULL DEFAULT 0,
    "onlineOrderFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "adjustment" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(10,2) NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "dueDate" DATE NOT NULL,
    "paidAt" TIMESTAMP(3),
    "paidMethod" TEXT,
    "paidRef" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "organizationId" TEXT DEFAULT '',
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "phoneKey" TEXT,
ADD COLUMN     "username" TEXT,
ALTER COLUMN "email" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Setting" ADD COLUMN     "deliveryFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "minOrder" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "organizationId" TEXT DEFAULT '',
ADD COLUMN     "storefrontDelivery" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "storefrontEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "storefrontNotice" TEXT,
ADD COLUMN     "storefrontPickup" BOOLEAN NOT NULL DEFAULT true,
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "currency" SET DEFAULT 'BDT',
ALTER COLUMN "locale" SET DEFAULT 'bn-BD',
ALTER COLUMN "timezone" SET DEFAULT 'Asia/Dhaka',
ALTER COLUMN "language" SET DEFAULT 'bn';

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "MenuItem" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "PriceRule" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "PriceRuleTarget" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "ComboSlot" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "ComboOption" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "StockBatch" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "PrepIngredient" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Modifier" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "ModifierIngredient" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "StockCount" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "StockCountLine" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "RecipeIngredient" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Purchase" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "PurchaseOrderLine" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '',
ADD COLUMN     "transferId" TEXT;

-- AlterTable
ALTER TABLE "UsageLog" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "acceptedAt" TIMESTAMP(3),
ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "contactName" TEXT,
ADD COLUMN     "contactPhone" TEXT,
ADD COLUMN     "deliveryAddress" TEXT,
ADD COLUMN     "deliveryFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "organizationId" TEXT DEFAULT '',
ADD COLUMN     "publicToken" TEXT,
ADD COLUMN     "source" "OrderSource" NOT NULL DEFAULT 'POS',
ALTER COLUMN "createdById" DROP NOT NULL;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "OrderItemComponent" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "DiningTable" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "OrderItemModifier" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Shift" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "CashMovement" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Counter" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "SupplierPayment" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "LoyaltyEntry" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "Refund" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- AlterTable
ALTER TABLE "RefundLine" ADD COLUMN     "organizationId" TEXT DEFAULT '';

-- Everything that exists today becomes the first organization and its main branch.
-- A fresh (empty) database gets neither: its first organization is created in the platform admin,
-- so production does not start with an active, billable "My Restaurant".
INSERT INTO "Organization" ("id", "slug", "name", "plan", "status", "installPaid", "createdAt", "updatedAt")
SELECT 'org_main', 'main', COALESCE((SELECT "restaurantName" FROM "Setting" ORDER BY "id" LIMIT 1), 'My Restaurant'),
       'BASIC', 'ACTIVE', true, NOW(), NOW()
WHERE EXISTS (SELECT 1 FROM "User") OR EXISTS (SELECT 1 FROM "Setting")
   OR EXISTS (SELECT 1 FROM "Category") OR EXISTS (SELECT 1 FROM "MenuItem")
   OR EXISTS (SELECT 1 FROM "InventoryItem") OR EXISTS (SELECT 1 FROM "Supplier")
   OR EXISTS (SELECT 1 FROM "Order") OR EXISTS (SELECT 1 FROM "Customer");

INSERT INTO "Branch" ("id", "organizationId", "name", "code", "address", "phone", "active", "sortOrder", "createdAt", "updatedAt")
SELECT 'branch_main', 'org_main', 'Main branch', 'MAIN',
       (SELECT "address" FROM "Setting" ORDER BY "id" LIMIT 1),
       (SELECT "phone" FROM "Setting" ORDER BY "id" LIMIT 1),
       true, 0, NOW(), NOW()
WHERE EXISTS (SELECT 1 FROM "Organization" WHERE "id" = 'org_main');

UPDATE "User" SET "organizationId" = 'org_main';

UPDATE "Setting" SET "organizationId" = 'org_main';

UPDATE "Category" SET "organizationId" = 'org_main';

UPDATE "MenuItem" SET "organizationId" = 'org_main';

UPDATE "PriceRule" SET "organizationId" = 'org_main';

UPDATE "PriceRuleTarget" SET "organizationId" = 'org_main';

UPDATE "ComboSlot" SET "organizationId" = 'org_main';

UPDATE "ComboOption" SET "organizationId" = 'org_main';

UPDATE "Supplier" SET "organizationId" = 'org_main';

UPDATE "InventoryItem" SET "organizationId" = 'org_main';

UPDATE "StockBatch" SET "organizationId" = 'org_main';

UPDATE "StockBatch" SET "branchId" = 'branch_main';

UPDATE "PrepIngredient" SET "organizationId" = 'org_main';

UPDATE "Modifier" SET "organizationId" = 'org_main';

UPDATE "ModifierIngredient" SET "organizationId" = 'org_main';

UPDATE "StockCount" SET "organizationId" = 'org_main';

UPDATE "StockCount" SET "branchId" = 'branch_main';

UPDATE "StockCountLine" SET "organizationId" = 'org_main';

UPDATE "RecipeIngredient" SET "organizationId" = 'org_main';

UPDATE "Purchase" SET "organizationId" = 'org_main';

UPDATE "Purchase" SET "branchId" = 'branch_main';

UPDATE "PurchaseOrder" SET "organizationId" = 'org_main';

UPDATE "PurchaseOrder" SET "branchId" = 'branch_main';

UPDATE "PurchaseOrderLine" SET "organizationId" = 'org_main';

UPDATE "StockMovement" SET "organizationId" = 'org_main';

UPDATE "StockMovement" SET "branchId" = 'branch_main';

UPDATE "UsageLog" SET "organizationId" = 'org_main';

UPDATE "UsageLog" SET "branchId" = 'branch_main';

UPDATE "Order" SET "organizationId" = 'org_main';

UPDATE "Order" SET "branchId" = 'branch_main';

UPDATE "OrderItem" SET "organizationId" = 'org_main';

UPDATE "OrderItemComponent" SET "organizationId" = 'org_main';

UPDATE "DiningTable" SET "organizationId" = 'org_main';

UPDATE "DiningTable" SET "branchId" = 'branch_main';

UPDATE "OrderItemModifier" SET "organizationId" = 'org_main';

UPDATE "Payment" SET "organizationId" = 'org_main';

UPDATE "Shift" SET "organizationId" = 'org_main';

UPDATE "Shift" SET "branchId" = 'branch_main';

UPDATE "CashMovement" SET "organizationId" = 'org_main';

UPDATE "Expense" SET "organizationId" = 'org_main';

UPDATE "AuditLog" SET "organizationId" = 'org_main';

UPDATE "Counter" SET "organizationId" = 'org_main';

UPDATE "SupplierPayment" SET "organizationId" = 'org_main';

UPDATE "Customer" SET "organizationId" = 'org_main';

UPDATE "LoyaltyEntry" SET "organizationId" = 'org_main';

UPDATE "Refund" SET "organizationId" = 'org_main';

UPDATE "Refund" SET "branchId" = 'branch_main';

UPDATE "RefundLine" SET "organizationId" = 'org_main';

UPDATE "Expense" SET "branchId" = 'branch_main';

UPDATE "AuditLog" SET "branchId" = 'branch_main';

UPDATE "SupplierPayment" SET "branchId" = 'branch_main';

UPDATE "LoyaltyEntry" SET "branchId" = 'branch_main';

-- Stock on hand and average cost move to the main branch.
INSERT INTO "BranchStock" ("organizationId", "branchId", "inventoryItemId", "quantity", "unitCost", "updatedAt")
SELECT 'org_main', 'branch_main', "id", "quantity", "unitCost", NOW() FROM "InventoryItem";

ALTER TABLE "InventoryItem" DROP COLUMN "quantity", DROP COLUMN "unitCost";

-- Order and purchase-order numbers now count per branch.
UPDATE "Counter" SET "id" = 'branch_main:' || "id";

-- Managers and cashiers keep working in the main branch; owners reach every branch without rows here.
INSERT INTO "UserBranch" ("organizationId", "userId", "branchId")
SELECT 'org_main', "id", 'branch_main' FROM "User" WHERE "role" <> 'OWNER';

-- Every row now has its tenant; make the columns required.
ALTER TABLE "User" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Category" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "MenuItem" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "PriceRule" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "PriceRuleTarget" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "ComboSlot" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "ComboOption" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Supplier" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "InventoryItem" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "StockBatch" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "StockBatch" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "PrepIngredient" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Modifier" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "ModifierIngredient" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "StockCount" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "StockCount" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "StockCountLine" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "RecipeIngredient" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Purchase" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Purchase" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "PurchaseOrder" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "PurchaseOrder" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "PurchaseOrderLine" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "StockMovement" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "StockMovement" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "UsageLog" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "UsageLog" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "Order" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Order" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "OrderItem" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "OrderItemComponent" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "DiningTable" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "DiningTable" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "OrderItemModifier" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Payment" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Shift" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Shift" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "CashMovement" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Expense" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "AuditLog" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Counter" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "SupplierPayment" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Customer" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "LoyaltyEntry" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Refund" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Refund" ALTER COLUMN "branchId" SET NOT NULL;
ALTER TABLE "RefundLine" ALTER COLUMN "organizationId" SET NOT NULL;

-- DropIndex
DROP INDEX "User_email_key";

-- DropIndex
DROP INDEX "Category_name_key";

-- DropIndex
DROP INDEX "Supplier_name_key";

-- DropIndex
DROP INDEX "InventoryItem_name_key";

-- DropIndex
DROP INDEX "PurchaseOrder_number_key";

-- DropIndex
DROP INDEX "PurchaseOrder_status_createdAt_idx";

-- DropIndex
DROP INDEX "StockMovement_type_createdAt_idx";

-- DropIndex
DROP INDEX "Order_createdAt_idx";

-- DropIndex
DROP INDEX "Order_status_createdAt_idx";

-- DropIndex
DROP INDEX "Order_status_paidAt_idx";

-- DropIndex
DROP INDEX "Order_kitchenStatus_idx";

-- DropIndex
DROP INDEX "Order_orderNumber_key";

-- DropIndex
DROP INDEX "DiningTable_name_key";

-- DropIndex
DROP INDEX "Expense_date_idx";

-- DropIndex
DROP INDEX "AuditLog_createdAt_idx";

-- DropIndex
DROP INDEX "Customer_phoneKey_key";

-- DropIndex
DROP INDEX "Customer_name_idx";

-- CreateIndex
CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

-- CreateIndex
CREATE INDEX "Branch_organizationId_idx" ON "Branch"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_organizationId_code_key" ON "Branch"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Domain_hostname_key" ON "Domain"("hostname");

-- CreateIndex
CREATE INDEX "Domain_organizationId_idx" ON "Domain"("organizationId");

-- CreateIndex
CREATE INDEX "UserBranch_branchId_idx" ON "UserBranch"("branchId");

-- CreateIndex
CREATE INDEX "BranchStock_inventoryItemId_idx" ON "BranchStock"("inventoryItemId");

-- CreateIndex
CREATE INDEX "BranchStock_organizationId_idx" ON "BranchStock"("organizationId");

-- CreateIndex
CREATE INDEX "BranchMenuItem_organizationId_idx" ON "BranchMenuItem"("organizationId");

-- CreateIndex
CREATE INDEX "BranchMenuItem_menuItemId_idx" ON "BranchMenuItem"("menuItemId");

-- CreateIndex
CREATE INDEX "StockTransfer_fromBranchId_status_idx" ON "StockTransfer"("fromBranchId", "status");

-- CreateIndex
CREATE INDEX "StockTransfer_toBranchId_status_idx" ON "StockTransfer"("toBranchId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_organizationId_number_key" ON "StockTransfer"("organizationId", "number");

-- CreateIndex
CREATE INDEX "StockTransferLine_transferId_idx" ON "StockTransferLine"("transferId");

-- CreateIndex
CREATE INDEX "StockTransferLine_organizationId_idx" ON "StockTransferLine"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformUser_email_key" ON "PlatformUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_number_key" ON "Invoice"("number");

-- CreateIndex
CREATE INDEX "Invoice_status_dueDate_idx" ON "Invoice"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_organizationId_periodStart_key" ON "Invoice"("organizationId", "periodStart");

-- CreateIndex
CREATE UNIQUE INDEX "User_organizationId_email_key" ON "User"("organizationId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "User_organizationId_phoneKey_key" ON "User"("organizationId", "phoneKey");

-- CreateIndex
CREATE UNIQUE INDEX "User_organizationId_username_key" ON "User"("organizationId", "username");

-- CreateIndex
CREATE UNIQUE INDEX "Setting_organizationId_key" ON "Setting"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_organizationId_name_key" ON "Category"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_organizationId_name_key" ON "Supplier"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryItem_organizationId_name_key" ON "InventoryItem"("organizationId", "name");

-- CreateIndex
CREATE INDEX "PurchaseOrder_branchId_status_createdAt_idx" ON "PurchaseOrder"("branchId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_branchId_number_key" ON "PurchaseOrder"("branchId", "number");

-- CreateIndex
CREATE INDEX "StockMovement_organizationId_type_createdAt_idx" ON "StockMovement"("organizationId", "type", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_branchId_inventoryItemId_createdAt_idx" ON "StockMovement"("branchId", "inventoryItemId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_publicToken_key" ON "Order"("publicToken");

-- CreateIndex
CREATE INDEX "Order_organizationId_createdAt_idx" ON "Order"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_organizationId_status_paidAt_idx" ON "Order"("organizationId", "status", "paidAt");

-- CreateIndex
CREATE INDEX "Order_branchId_status_paidAt_idx" ON "Order"("branchId", "status", "paidAt");

-- CreateIndex
CREATE INDEX "Order_branchId_kitchenStatus_idx" ON "Order"("branchId", "kitchenStatus");

-- CreateIndex
CREATE INDEX "Order_branchId_source_status_idx" ON "Order"("branchId", "source", "status");

-- CreateIndex
CREATE INDEX "Order_organizationId_source_paidAt_idx" ON "Order"("organizationId", "source", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_branchId_orderNumber_key" ON "Order"("branchId", "orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "DiningTable_branchId_name_key" ON "DiningTable"("branchId", "name");

-- CreateIndex
CREATE INDEX "Expense_organizationId_date_idx" ON "Expense"("organizationId", "date");

-- CreateIndex
CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "Customer_organizationId_name_idx" ON "Customer"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_organizationId_phoneKey_key" ON "Customer"("organizationId", "phoneKey");

-- AddForeignKey
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Domain" ADD CONSTRAINT "Domain_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBranch" ADD CONSTRAINT "UserBranch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBranch" ADD CONSTRAINT "UserBranch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBranch" ADD CONSTRAINT "UserBranch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchStock" ADD CONSTRAINT "BranchStock_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchStock" ADD CONSTRAINT "BranchStock_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchStock" ADD CONSTRAINT "BranchStock_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceRule" ADD CONSTRAINT "PriceRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceRule" ADD CONSTRAINT "PriceRule_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchMenuItem" ADD CONSTRAINT "BranchMenuItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchMenuItem" ADD CONSTRAINT "BranchMenuItem_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchMenuItem" ADD CONSTRAINT "BranchMenuItem_menuItemId_fkey" FOREIGN KEY ("menuItemId") REFERENCES "MenuItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceRuleTarget" ADD CONSTRAINT "PriceRuleTarget_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComboSlot" ADD CONSTRAINT "ComboSlot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComboOption" ADD CONSTRAINT "ComboOption_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrepIngredient" ADD CONSTRAINT "PrepIngredient_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Modifier" ADD CONSTRAINT "Modifier_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModifierIngredient" ADD CONSTRAINT "ModifierIngredient_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockCount" ADD CONSTRAINT "StockCount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockCount" ADD CONSTRAINT "StockCount_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockCountLine" ADD CONSTRAINT "StockCountLine_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageLog" ADD CONSTRAINT "UsageLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageLog" ADD CONSTRAINT "UsageLog_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItemComponent" ADD CONSTRAINT "OrderItemComponent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiningTable" ADD CONSTRAINT "DiningTable_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiningTable" ADD CONSTRAINT "DiningTable_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItemModifier" ADD CONSTRAINT "OrderItemModifier_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Counter" ADD CONSTRAINT "Counter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyEntry" ADD CONSTRAINT "LoyaltyEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyEntry" ADD CONSTRAINT "LoyaltyEntry_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundLine" ADD CONSTRAINT "RefundLine_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_fromBranchId_fkey" FOREIGN KEY ("fromBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_toBranchId_fkey" FOREIGN KEY ("toBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransferLine" ADD CONSTRAINT "StockTransferLine_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransferLine" ADD CONSTRAINT "StockTransferLine_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransferLine" ADD CONSTRAINT "StockTransferLine_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
