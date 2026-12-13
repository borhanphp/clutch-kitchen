import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { branchCosts, changeStock, deductStock } from "@/lib/inventory";
import { currentBranchId } from "@/lib/branch";
import { addNeeds, roundNeeds, unitNeeds, type RecipeLine } from "@/lib/stock-math";
import type { AppSettings } from "@/lib/settings";
import { countOf } from "@/lib/format";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

export const recordUsageSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int("Quantity must be a whole number").positive("Enter a quantity of at least 1").max(10_000),
  note: z.string().trim().max(200).optional(),
});

export type RecordUsageInput = z.infer<typeof recordUsageSchema>;

// Total of each ingredient used by `quantity` units, e.g. 5 × 0.25 kg meat = 1.25 kg,
// grossed up for trimming loss (5 × 0.25 kg onion at 20% loss = 1.5625 kg).
export function ingredientUsage(recipes: RecipeLine[], quantity: number, lossOf: (id: string) => number = () => 0) {
  return roundNeeds(addNeeds(new Map(), unitNeeds(recipes, [], lossOf), quantity));
}

export async function recordUsage(input: RecordUsageInput, userId: string, settings: AppSettings) {
  const branchId = await currentBranchId();
  return prisma.$transaction(async (tx) => {
    const menuItem = await tx.menuItem.findUnique({
      where: { id: input.menuItemId },
      include: { recipes: { include: { inventoryItem: true } }, _count: { select: { comboSlots: true } } },
    });
    if (!menuItem || menuItem.archived) throw new ApiError(404, "Menu item not found");
    if (menuItem._count.comboSlots > 0) {
      throw new ApiError(400, `${menuItem.name} is a set meal. Count the dishes in it instead.`);
    }
    if (menuItem.recipes.length === 0) {
      throw new ApiError(400, `${menuItem.name} has no recipe. Add its ingredients on the Menu page first.`);
    }

    const loss = new Map(menuItem.recipes.map((r) => [r.inventoryItemId, Number(r.inventoryItem.trimLossPercent)]));
    const totals = ingredientUsage(
      menuItem.recipes.map((r) => ({ inventoryItemId: r.inventoryItemId, quantityUsed: Number(r.quantityUsed) })),
      input.quantity,
      (id) => loss.get(id) ?? 0,
    );
    // Lock rows in a stable order so concurrent writers cannot deadlock.
    const ordered = [...totals].sort(([a], [b]) => a.localeCompare(b));
    for (const [inventoryItemId, qty] of ordered) {
      await deductStock(tx, branchId, inventoryItemId, qty, settings.allowNegativeStock);
    }

    const log = await tx.usageLog.create({
      data: {
        branchId,
        menuItemId: menuItem.id,
        name: menuItem.name,
        quantity: input.quantity,
        note: input.note || null,
        createdById: userId,
      },
    });

    const costs = await branchCosts(tx, branchId, [...totals.keys()]);
    const label = `${input.quantity} × ${menuItem.name}${input.note ? ` (${input.note})` : ""}`;
    await tx.stockMovement.createMany({
      data: ordered.map(([inventoryItemId, qty]) => ({
        branchId,
        inventoryItemId,
        type: "USAGE" as const,
        quantity: -qty,
        unitCost: costs.get(inventoryItemId) ?? 0,
        usageLogId: log.id,
        userId,
        note: `Manual usage: ${label}`,
      })),
    });

    await audit(
      {
        userId,
        action: "inventory.usage",
        entity: "UsageLog",
        entityId: log.id,
        summary: `Recorded manual usage ${label}; deducted ${countOf(ordered.length, "ingredient", "ingredients")} from stock`,
      },
      tx,
    );
    return log;
  }, TX_OPTIONS);
}

export async function reverseUsage(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.usageLog.updateMany({
      where: { id, reversedAt: null },
      data: { reversedAt: new Date() },
    });
    if (count === 0) {
      const exists = await tx.usageLog.findUnique({ where: { id }, select: { id: true } });
      throw new ApiError(exists ? 409 : 404, exists ? "This entry was already undone" : "Entry not found");
    }
    const log = await tx.usageLog.findUniqueOrThrow({ where: { id } });

    const taken = await tx.stockMovement.findMany({
      where: { usageLogId: id, type: "USAGE", quantity: { lt: 0 } },
    });
    for (const m of taken) {
      await changeStock(tx, m.branchId, m.inventoryItemId, -Number(m.quantity));
    }
    if (taken.length) {
      await tx.stockMovement.createMany({
        data: taken.map((m) => ({
          branchId: m.branchId,
          inventoryItemId: m.inventoryItemId,
          type: "USAGE" as const,
          quantity: -Number(m.quantity),
          unitCost: m.unitCost,
          usageLogId: id,
          userId,
          note: `Undo manual usage: ${log.quantity} × ${log.name}`,
        })),
      });
    }

    await audit(
      {
        userId,
        action: "inventory.usage.undo",
        entity: "UsageLog",
        entityId: id,
        summary: `Undid manual usage of ${log.quantity} × ${log.name}; returned ingredients to stock`,
      },
      tx,
    );
    return log;
  }, TX_OPTIONS);
}
