import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { deductStock, lockInventoryItem, weightedAverageCost } from "@/lib/inventory";
import { grossUp, round4 } from "@/lib/stock-math";
import type { AppSettings } from "@/lib/settings";
import { expiryFor, recordBatch } from "@/lib/expiry";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

// A prep item (sauce, dough, marinade) is made in batches from other stock items.
export const prepSchema = z
  .object({
    batchYield: z.number().positive("Say how much one batch makes"),
    components: z
      .array(
        z.object({
          inventoryItemId: z.string().min(1),
          quantityUsed: z.number().positive("Batch quantities must be above zero"),
        }),
      )
      .min(1, "A prep item needs at least one ingredient")
      .max(50),
  })
  .nullable();

export type PrepInput = z.infer<typeof prepSchema>;

/** Checks a prep definition. Prep items are made from raw stock only, so there are no loops. */
export async function validatePrep(tx: Prisma.TransactionClient, selfId: string | null, prep: NonNullable<PrepInput>) {
  const ids = prep.components.map((c) => c.inventoryItemId);
  if (new Set(ids).size !== ids.length) throw new ApiError(400, "Each ingredient can only appear once in a batch");
  if (selfId && ids.includes(selfId)) throw new ApiError(400, "A prep item cannot be made from itself");
  const found = await tx.inventoryItem.findMany({ where: { id: { in: ids } }, select: { name: true, archived: true, isPrep: true } });
  if (found.length !== ids.length || found.some((f) => f.archived)) {
    throw new ApiError(400, "A batch ingredient no longer exists");
  }
  const nested = found.find((f) => f.isPrep);
  if (nested) throw new ApiError(400, `${nested.name} is itself a prep item. Batches are made from raw stock only.`);
  if (selfId) {
    const usedIn = await tx.prepIngredient.count({ where: { inventoryItemId: selfId } });
    if (usedIn) throw new ApiError(409, "This item is an ingredient of another prep item, so it cannot be a prep item itself");
  }
}

export const makeBatchSchema = z.object({
  batches: z.number().positive("Enter how many batches were made").max(1000),
  // What actually came out, when it differs from batches × yield.
  produced: z.number().positive().optional(),
  note: z.string().trim().max(200).optional(),
});

/** Takes the ingredients for `batches` out of stock and puts the prep item in, at their combined cost. */
export async function makeBatch(prepItemId: string, input: z.infer<typeof makeBatchSchema>, userId: string, settings: AppSettings) {
  return prisma.$transaction(async (tx) => {
    const prep = await tx.inventoryItem.findUnique({
      where: { id: prepItemId },
      include: { prepComponents: { include: { inventoryItem: true } } },
    });
    if (!prep) throw new ApiError(404, "Stock item not found");
    if (prep.archived) throw new ApiError(409, "This item is archived");
    if (!prep.isPrep || !prep.prepComponents.length || !prep.batchYield) {
      throw new ApiError(400, `${prep.name} is not set up as a prep item`);
    }

    const used = new Map(
      prep.prepComponents.map((c) => [
        c.inventoryItemId,
        round4(grossUp(Number(c.quantityUsed) * input.batches, Number(c.inventoryItem.trimLossPercent))),
      ]),
    );
    const produced = round4(input.produced ?? Number(prep.batchYield) * input.batches);
    if (!(produced > 0)) throw new ApiError(400, "The batch must make more than zero");
    const cost = prep.prepComponents.reduce((s, c) => s + (used.get(c.inventoryItemId) ?? 0) * Number(c.inventoryItem.unitCost), 0);

    // Lock every row in one stable order so concurrent sales and batches cannot deadlock.
    const order = [...used.keys(), prep.id].sort();
    let current = prep;
    for (const id of order) {
      if (id === prep.id) current = { ...prep, ...(await lockInventoryItem(tx, id)) };
      else await deductStock(tx, id, used.get(id)!, settings.allowNegativeStock);
    }

    const prevQty = Number(current.quantity);
    const unitCost = weightedAverageCost(prevQty, Number(current.unitCost), produced, cost / produced);
    await tx.inventoryItem.update({
      where: { id: prep.id },
      data: { quantity: round4(prevQty + produced), unitCost },
    });
    // A fresh batch keeps for the item's shelf life.
    await recordBatch(tx, {
      inventoryItemId: prep.id,
      quantity: produced,
      expiresOn: expiryFor(null, prep.shelfLifeDays, settings.timezone),
      note: "Prep batch",
    });

    const label = `${input.batches} batch${input.batches === 1 ? "" : "es"} of ${prep.name} (${produced} ${prep.unit})`;
    const note = `Prep: ${label}${input.note ? ` · ${input.note}` : ""}`;
    await tx.stockMovement.createMany({
      data: [
        ...prep.prepComponents.map((c) => ({
          inventoryItemId: c.inventoryItemId,
          type: "PREP_OUT" as const,
          quantity: -(used.get(c.inventoryItemId) ?? 0),
          unitCost: c.inventoryItem.unitCost,
          userId,
          note,
        })),
        { inventoryItemId: prep.id, type: "PREP_IN" as const, quantity: produced, unitCost: round4(cost / produced), userId, note },
      ],
    });

    await audit(
      {
        userId,
        action: "inventory.prep",
        entity: "InventoryItem",
        entityId: prep.id,
        summary: `Made ${label} from ${prep.prepComponents.length} ingredient(s), cost ${cost.toFixed(2)}`,
      },
      tx,
    );
    return { produced, cost: round4(cost) };
  }, TX_OPTIONS);
}
