import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { titled } from "@/lib/i18n-server";
import { CountClient } from "./count-client";

export const generateMetadata = titled("Count stock");

export default async function CountStockPage() {
  await requireCapability("inventory:edit");
  const branchId = await currentBranchId();
  const items = (
    await prisma.inventoryItem.findMany({
      where: { archived: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: true, isPrep: true, ...withStock(branchId) },
    })
  ).map(flattenStock);

  return (
    <CountClient
      items={items.map((i) => ({
        id: i.id,
        name: i.name,
        unit: i.unit,
        expected: Number(i.quantity),
        unitCost: Number(i.unitCost),
        isPrep: i.isPrep,
      }))}
    />
  );
}
