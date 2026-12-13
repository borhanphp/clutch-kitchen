import { grossUp } from "@/lib/stock-math";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { withStock } from "@/lib/inventory";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { ManualUsageClient } from "./manual-usage-client";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Manual usage");

export default async function ManualUsagePage() {
  const session = await requireCapability("inventory:usage");
  const settings = await getSettings();
  const branchId = await currentBranchId();
  const [menuItems, logs] = await Promise.all([
    prisma.menuItem.findMany({
      // Set meals are counted as the dishes in them.
      where: { archived: false, recipes: { some: {} }, comboSlots: { none: {} } },
      orderBy: [{ category: { sortOrder: "asc" } }, { name: "asc" }],
      include: {
        category: { select: { name: true } },
        recipes: { include: { inventoryItem: { select: { id: true, name: true, unit: true, trimLossPercent: true, ...withStock(branchId) } } } },
      },
    }),
    prisma.usageLog.findMany({
      where: { branchId },
      take: 50,
      orderBy: { createdAt: "desc" },
      include: { createdBy: { select: { name: true } } },
    }),
  ]);

  return (
    <ManualUsageClient
      mode={settings.stockDeductionMode}
      allowNegative={settings.allowNegativeStock}
      canUndo={can(session.user.role, "inventory:edit")}
      menuItems={menuItems.map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category.name,
        recipes: m.recipes.map((r) => ({
          inventoryItemId: r.inventoryItemId,
          name: r.inventoryItem.name,
          unit: r.inventoryItem.unit,
          onHand: Number(r.inventoryItem.stock[0]?.quantity ?? 0),
          // What actually leaves stock per item, trimming loss included.
          quantityUsed: grossUp(Number(r.quantityUsed), Number(r.inventoryItem.trimLossPercent)),
        })),
      }))}
      logs={logs.map((l) => ({
        id: l.id,
        name: l.name,
        quantity: l.quantity,
        note: l.note,
        user: l.createdBy.name,
        reversed: !!l.reversedAt,
        createdAt: l.createdAt.toISOString(),
      }))}
    />
  );
}
