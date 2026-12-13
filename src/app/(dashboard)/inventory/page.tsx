import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { InventoryClient } from "./inventory-client";
import { expirySummary } from "@/lib/expiry";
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

  const branchId = await currentBranchId();
  const [settings, stockedItems, suppliers, recipeCounts, prepCounts, optionCounts, stockedActive] = await Promise.all([
    getSettings(),
    prisma.inventoryItem.findMany({
      where: { archived: filter === "archived" },
      orderBy: { name: "asc" },
      include: {
        supplier: { select: { id: true, name: true } },
        prepComponents: { select: { inventoryItemId: true, quantityUsed: true } },
        ...withStock(branchId),
      },
    }),
    prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.recipeIngredient.groupBy({ by: ["inventoryItemId"], _count: true }),
    prisma.prepIngredient.groupBy({ by: ["inventoryItemId"], _count: true }),
    prisma.modifierIngredient.groupBy({ by: ["inventoryItemId"], _count: true }),
    // Every live item, for picking batch ingredients and showing what a batch will use.
    prisma.inventoryItem.findMany({
      where: { archived: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: true, trimLossPercent: true, isPrep: true, ...withStock(branchId) },
    }),
  ]);
  const items = stockedItems.map(flattenStock);
  const active = stockedActive.map(flattenStock);
  const count = (rows: { inventoryItemId: string; _count: number }[]) => new Map(rows.map((r) => [r.inventoryItemId, r._count]));
  const expiry = await expirySummary(settings);
  const usedIn = count(recipeCounts);
  const usedInPreps = count(prepCounts);
  const usedInOptions = count(optionCounts);

  return (
    <InventoryClient
      filter={filter}
      query={sp.q ?? ""}
      canEdit={can(session.user.role, "inventory:edit")}
      allowNegative={settings.allowNegativeStock}
      expiry={expiry}
      suppliers={suppliers}
      stock={active.map((s) => ({
        id: s.id,
        name: s.name,
        unit: s.unit,
        unitCost: Number(s.unitCost),
        trimLossPercent: Number(s.trimLossPercent),
        isPrep: s.isPrep,
        quantity: Number(s.quantity),
      }))}
      items={items.map((i) => ({
        id: i.id,
        name: i.name,
        unit: i.unit,
        quantity: Number(i.quantity),
        unitCost: Number(i.unitCost),
        reorderLevel: Number(i.reorderLevel),
        parLevel: i.parLevel != null ? Number(i.parLevel) : null,
        shelfLifeDays: i.shelfLifeDays,
        trimLossPercent: Number(i.trimLossPercent),
        isPrep: i.isPrep,
        batchYield: i.batchYield != null ? Number(i.batchYield) : null,
        components: i.prepComponents.map((c) => ({ inventoryItemId: c.inventoryItemId, quantityUsed: Number(c.quantityUsed) })),
        archived: i.archived,
        supplierId: i.supplier?.id ?? null,
        supplierName: i.supplier?.name ?? null,
        usedIn: usedIn.get(i.id) ?? 0,
        usedInPreps: usedInPreps.get(i.id) ?? 0,
        usedInOptions: usedInOptions.get(i.id) ?? 0,
      }))}
    />
  );
}
