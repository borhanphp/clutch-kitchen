import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { reorderSuggestions } from "@/lib/purchase-orders";
import { titled } from "@/lib/i18n-server";
import { NewOrdersClient } from "./new-orders-client";

export const generateMetadata = titled("New purchase order");

export const dynamic = "force-dynamic";

export default async function NewPurchaseOrderPage() {
  await requireCapability("inventory:edit");
  const branchId = await currentBranchId();
  const [suggestions, stocked, suppliers] = await Promise.all([
    reorderSuggestions(),
    prisma.inventoryItem.findMany({
      // Prep items are made in-house, never bought.
      where: { archived: false, isPrep: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: true, supplierId: true, ...withStock(branchId) },
    }),
    prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const stock = stocked.map(flattenStock);
  return (
    <NewOrdersClient
      suggestions={suggestions}
      suppliers={suppliers}
      stock={stock.map((s) => ({ ...s, unitCost: Number(s.unitCost), quantity: Number(s.quantity) }))}
    />
  );
}
