import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { InventoryClient } from "./inventory-client";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Inventory");

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; q?: string }>;
}) {
  const session = await requireCapability("inventory:view");
  const sp = await searchParams;
  const filter = sp.filter === "low" || sp.filter === "archived" ? sp.filter : "all";

  const [items, suppliers, recipeCounts] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: { archived: filter === "archived" },
      orderBy: { name: "asc" },
      include: { supplier: { select: { id: true, name: true } } },
    }),
    prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.recipeIngredient.groupBy({ by: ["inventoryItemId"], _count: true }),
  ]);
  const usedIn = new Map(recipeCounts.map((r) => [r.inventoryItemId, r._count]));

  return (
    <InventoryClient
      filter={filter}
      query={sp.q ?? ""}
      canEdit={can(session.user.role, "inventory:edit")}
      suppliers={suppliers}
      items={items.map((i) => ({
        id: i.id,
        name: i.name,
        unit: i.unit,
        quantity: Number(i.quantity),
        unitCost: Number(i.unitCost),
        reorderLevel: Number(i.reorderLevel),
        archived: i.archived,
        supplierId: i.supplier?.id ?? null,
        supplierName: i.supplier?.name ?? null,
        usedIn: usedIn.get(i.id) ?? 0,
      }))}
    />
  );
}
