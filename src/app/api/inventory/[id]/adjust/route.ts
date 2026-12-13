import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { lockInventoryItem, round4, setStock } from "@/lib/inventory";
import { currentBranchId } from "@/lib/branch";
import { getSettings } from "@/lib/settings";
import { recordStockCount } from "@/lib/stock-count";

const schema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("delta"),
    quantity: z.number().refine((n) => n !== 0, "Enter a non-zero amount"),
    note: z.string().trim().max(200).optional(),
  }),
  z.object({
    mode: z.literal("count"),
    quantity: z.number().nonnegative("A stock count cannot be negative"),
    note: z.string().trim().max(200).optional(),
  }),
  z.object({
    mode: z.literal("waste"),
    quantity: z.number().positive("Enter how much was wasted"),
    note: z.string().trim().min(2, "Say why it was wasted").max(200),
  }),
]);

export const POST = route<{ id: string }>("inventory:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, schema);
  // A one-item count is a stock take like any other, so it shows up in count history and variance.
  if (body.mode === "count") {
    await recordStockCount(
      { note: body.note, lines: [{ inventoryItemId: params.id, counted: body.quantity }] },
      session.user.id,
    );
    return prisma.inventoryItem.findUniqueOrThrow({ where: { id: params.id } });
  }
  const settings = await getSettings();
  const branchId = await currentBranchId();

  return prisma.$transaction(async (tx) => {
    const item = await lockInventoryItem(tx, params.id, branchId);
    if (item.archived) throw new ApiError(409, "This item is archived");
    const current = Number(item.quantity);

    const delta = round4(body.mode === "waste" ? -body.quantity : body.quantity);
    const next = round4(current + delta);
    if (next < 0 && !settings.allowNegativeStock) {
      throw new ApiError(409, `Only ${current} ${item.unit} of ${item.name} in stock`);
    }

    await setStock(tx, branchId, item.id, next);
    const updated = { ...item, quantity: next };
    const note = body.note || null;
    await tx.stockMovement.create({
      data: {
        branchId,
        inventoryItemId: item.id,
        type: body.mode === "waste" ? "WASTE" : "ADJUSTMENT",
        quantity: delta,
        unitCost: item.unitCost,
        note,
        userId: session.user.id,
      },
    });
    await audit(
      {
        userId: session.user.id,
        action: body.mode === "waste" ? "inventory.waste" : "inventory.adjust",
        entity: "InventoryItem",
        entityId: item.id,
        // "Wasted 0.1 kg of Rice", not "Wasted Rice by -0.1 kg".
        summary:
          body.mode === "waste"
            ? `Wasted ${-delta} ${item.unit} of ${item.name} (${current} → ${next} ${item.unit})${note ? `: ${note}` : ""}`
            : `Adjusted ${item.name} by ${delta > 0 ? "+" : ""}${delta} ${item.unit} (${current} → ${next} ${item.unit})${note ? `: ${note}` : ""}`,
      },
      tx,
    );
    return updated;
  });
});
