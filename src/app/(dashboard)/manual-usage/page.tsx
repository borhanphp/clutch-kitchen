import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { ManualUsageClient } from "./manual-usage-client";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Manual usage");

export default async function ManualUsagePage() {
  const session = await requireCapability("inventory:usage");
  const settings = await getSettings();
  const [menuItems, logs] = await Promise.all([
    prisma.menuItem.findMany({
      where: { archived: false, recipes: { some: {} } },
      orderBy: [{ category: { sortOrder: "asc" } }, { name: "asc" }],
      include: {
        category: { select: { name: true } },
        recipes: { include: { inventoryItem: { select: { id: true, name: true, unit: true, quantity: true } } } },
      },
    }),
    prisma.usageLog.findMany({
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
          onHand: Number(r.inventoryItem.quantity),
          quantityUsed: Number(r.quantityUsed),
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
