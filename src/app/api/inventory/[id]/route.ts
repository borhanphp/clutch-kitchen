import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { prepSchema, validatePrep } from "@/lib/prep";
import { currentBranchId } from "@/lib/branch";
import { ensureStockRow } from "@/lib/inventory";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  unit: z.string().trim().min(1).max(20).optional(),
  unitCost: z.number().nonnegative().optional(),
  reorderLevel: z.number().nonnegative().optional(),
  parLevel: z.number().nonnegative().nullable().optional(),
  shelfLifeDays: z.number().int().min(0).max(3650).nullable().optional(),
  trimLossPercent: z.number().min(0).max(95, "Trim loss must be below 95%").optional(),
  supplierId: z.string().min(1).nullable().optional(),
  archived: z.literal(false).optional(),
  // null turns a prep item back into a plain stock item.
  prep: prepSchema.optional(),
});

export const PATCH = route<{ id: string }>("inventory:edit", async ({ req, params, session }) => {
  const { prep, unitCost, ...body } = await parseBody(req, updateSchema);
  // Average cost is per branch; editing it changes the current branch's figure only.
  const branchId = await currentBranchId();

  return prisma.$transaction(async (tx) => {
    const before = await tx.inventoryItem.findUniqueOrThrow({ where: { id: params.id } });
    await ensureStockRow(tx, branchId, params.id);
    const stockKey = { branchId_inventoryItemId: { branchId, inventoryItemId: params.id } };
    const costBefore = (await tx.branchStock.findUniqueOrThrow({ where: stockKey })).unitCost;
    const costAfter = unitCost === undefined ? costBefore : (await tx.branchStock.update({ where: stockKey, data: { unitCost } })).unitCost;
    if (prep) await validatePrep(tx, params.id, prep);
    if (prep !== undefined) await tx.prepIngredient.deleteMany({ where: { prepItemId: params.id } });

    const item = await tx.inventoryItem.update({
      where: { id: params.id },
      data: {
        ...body,
        ...(prep === undefined
          ? {}
          : {
              isPrep: !!prep,
              batchYield: prep?.batchYield ?? null,
              prepComponents: prep ? { create: prep.components } : undefined,
            }),
      },
    });

    const changes: string[] = [];
    if (!costBefore.equals(costAfter)) {
      changes.push(`unit cost ${costBefore.toFixed(2)} → ${costAfter.toFixed(2)}`);
    }
    if (body.trimLossPercent !== undefined && !before.trimLossPercent.equals(item.trimLossPercent)) {
      changes.push(`trim loss ${before.trimLossPercent.toFixed(0)}% → ${item.trimLossPercent.toFixed(0)}%`);
    }
    if (prep !== undefined) changes.push(prep ? `batch recipe (${prep.components.length} ingredients)` : "no longer a prep item");
    if (body.archived === false && before.archived) changes.push("restored");
    await audit(
      {
        userId: session.user.id,
        action: "inventory.update",
        entity: "InventoryItem",
        entityId: item.id,
        summary: `Updated ${item.name}${changes.length ? `: ${changes.join(", ")}` : ""}`,
      },
      tx,
    );
    return { ...item, unitCost: costAfter };
  });
});

export const DELETE = route<{ id: string }>("inventory:edit", async ({ params, session }) => {
  const item = await prisma.inventoryItem.findUniqueOrThrow({
    where: { id: params.id },
    include: {
      recipes: { include: { menuItem: { select: { name: true } } } },
      usedInPreps: { include: { prepItem: { select: { name: true } } } },
      modifierIngredients: { include: { modifier: { select: { name: true, menuItem: { select: { name: true } } } } } },
      _count: { select: { movements: true } },
    },
  });

  const names = [
    ...item.recipes.map((r) => r.menuItem.name),
    ...item.usedInPreps.map((p) => p.prepItem.name),
    ...item.modifierIngredients.map((m) => `${m.modifier.menuItem.name} (${m.modifier.name})`),
  ];
  if (names.length > 0) {
    throw new ApiError(
      409,
      `${item.name} is used in: ${names.slice(0, 5).join(", ")}${names.length > 5 ? "…" : ""}. Remove it from those first.`,
    );
  }

  const archived = item._count.movements > 0;
  if (archived) {
    await prisma.inventoryItem.update({ where: { id: item.id }, data: { archived: true } });
  } else {
    await prisma.inventoryItem.delete({ where: { id: item.id } });
  }
  await audit({
    userId: session.user.id,
    action: archived ? "inventory.archive" : "inventory.delete",
    entity: "InventoryItem",
    entityId: item.id,
    summary: `${archived ? "Archived" : "Deleted"} stock item ${item.name}`,
  });
  return { ok: true, archived };
});
