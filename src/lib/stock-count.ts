import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { lockInventoryItem, setStock } from "@/lib/inventory";
import { currentBranchId } from "@/lib/branch";
import { round4 } from "@/lib/stock-math";
import { countOf } from "@/lib/format";

const TX_OPTIONS = { timeout: 30_000, maxWait: 10_000 };

export const stockCountSchema = z.object({
  note: z.string().trim().max(200).optional(),
  lines: z
    .array(
      z.object({
        inventoryItemId: z.string().min(1),
        counted: z.number().nonnegative("A stock count cannot be negative"),
      }),
    )
    .min(1, "Count at least one item")
    .max(1000),
});

export type StockCountInput = z.infer<typeof stockCountSchema>;

/**
 * Records a stock take. Each counted item is set to the counted amount; the gap between what the
 * system expected and what was found is booked as a COUNT movement, which is the unexplained loss
 * (or gain) the variance report shows.
 */
export async function recordStockCount(input: StockCountInput, userId: string) {
  const ids = input.lines.map((l) => l.inventoryItemId);
  if (new Set(ids).size !== ids.length) throw new ApiError(400, "Each stock item can only be counted once per count");

  // A count is of the branch the user is working in.
  const branchId = await currentBranchId();
  return prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.create({ data: { branchId, note: input.note || null, createdById: userId } });
    const lines = [...input.lines].sort((a, b) => a.inventoryItemId.localeCompare(b.inventoryItemId));

    let changed = 0;
    let varianceValue = 0;
    for (const line of lines) {
      const item = await lockInventoryItem(tx, line.inventoryItemId, branchId);
      if (item.archived) throw new ApiError(409, `${item.name} is archived`);
      const expected = Number(item.quantity);
      const counted = round4(line.counted);
      const delta = round4(counted - expected);

      await tx.stockCountLine.create({
        data: { countId: count.id, inventoryItemId: item.id, expected, counted, unitCost: item.unitCost },
      });
      if (delta === 0) continue;

      changed++;
      varianceValue += delta * Number(item.unitCost);
      await setStock(tx, branchId, item.id, counted);
      await tx.stockMovement.create({
        data: {
          branchId,
          inventoryItemId: item.id,
          type: "COUNT",
          quantity: delta,
          unitCost: item.unitCost,
          stockCountId: count.id,
          userId,
          note: `Stock count: ${counted} ${item.unit} (expected ${round4(expected)})${input.note ? ` · ${input.note}` : ""}`,
        },
      });
    }

    await audit(
      {
        userId,
        action: "inventory.count",
        entity: "StockCount",
        entityId: count.id,
        summary: `Counted ${countOf(lines.length, "item", "items")}; ${changed} differed from the system, net ${varianceValue >= 0 ? "+" : ""}${varianceValue.toFixed(2)}`,
      },
      tx,
    );
    return { id: count.id, counted: lines.length, changed, varianceValue: round4(varianceValue) };
  }, TX_OPTIONS);
}
