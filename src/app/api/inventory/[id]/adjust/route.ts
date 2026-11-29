import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { lockInventoryItem, round4 } from "@/lib/inventory";
import { getSettings } from "@/lib/settings";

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
  const settings = await getSettings();

  return prisma.$transaction(async (tx) => {
    const item = await lockInventoryItem(tx, params.id);
    if (item.archived) throw new ApiError(409, "This item is archived");
    const current = Number(item.quantity);

    const delta = round4(
      body.mode === "count"
        ? body.quantity - current
        : body.mode === "waste"
          ? -body.quantity
          : body.quantity,
    );
    if (delta === 0) throw new ApiError(400, "The count matches the current stock");
    const next = round4(current + delta);
    if (next < 0 && !settings.allowNegativeStock) {
      throw new ApiError(409, `Only ${current} ${item.unit} of ${item.name} in stock`);
    }

    const updated = await tx.inventoryItem.update({
      where: { id: item.id },
      data: { quantity: next },
    });
    const note =
      body.note || (body.mode === "count" ? `Stock count: ${body.quantity} ${item.unit}` : null);
    await tx.stockMovement.create({
      data: {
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
        summary: `${body.mode === "waste" ? "Wasted" : "Adjusted"} ${item.name} by ${delta > 0 ? "+" : ""}${delta} ${item.unit}${note ? ` (${note})` : ""}`,
      },
      tx,
    );
    return updated;
  });
});
