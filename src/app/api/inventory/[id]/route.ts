import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  unit: z.string().trim().min(1).max(20).optional(),
  unitCost: z.number().nonnegative().optional(),
  reorderLevel: z.number().nonnegative().optional(),
  supplierId: z.string().min(1).nullable().optional(),
  archived: z.literal(false).optional(),
});

export const PATCH = route<{ id: string }>("inventory:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, updateSchema);
  const before = await prisma.inventoryItem.findUniqueOrThrow({ where: { id: params.id } });
  const item = await prisma.inventoryItem.update({ where: { id: params.id }, data: body });

  const changes: string[] = [];
  if (body.unitCost !== undefined && !before.unitCost.equals(item.unitCost)) {
    changes.push(`unit cost ${before.unitCost.toFixed(2)} → ${item.unitCost.toFixed(2)}`);
  }
  if (body.archived === false && before.archived) changes.push("restored");
  await audit({
    userId: session.user.id,
    action: "inventory.update",
    entity: "InventoryItem",
    entityId: item.id,
    summary: `Updated ${item.name}${changes.length ? `: ${changes.join(", ")}` : ""}`,
  });
  return item;
});

export const DELETE = route<{ id: string }>("inventory:edit", async ({ params, session }) => {
  const item = await prisma.inventoryItem.findUniqueOrThrow({
    where: { id: params.id },
    include: {
      recipes: { include: { menuItem: { select: { name: true } } } },
      _count: { select: { movements: true } },
    },
  });

  if (item.recipes.length > 0) {
    const names = item.recipes.map((r) => r.menuItem.name);
    throw new ApiError(
      409,
      `${item.name} is used in: ${names.slice(0, 5).join(", ")}${names.length > 5 ? "…" : ""}. Remove it from those recipes first.`,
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
