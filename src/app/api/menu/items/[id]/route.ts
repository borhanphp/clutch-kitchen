import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { menuItemSchema, validateRecipes } from "@/lib/menu";

const patchSchema = menuItemSchema.partial().extend({ archived: z.boolean().optional() });

export const PATCH = route<{ id: string }>("menu:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, patchSchema);

  return prisma.$transaction(async (tx) => {
    const before = await tx.menuItem.findUniqueOrThrow({ where: { id: params.id } });
    if (body.recipes) {
      await validateRecipes(tx, body.recipes);
      await tx.recipeIngredient.deleteMany({ where: { menuItemId: params.id } });
    }

    const item = await tx.menuItem.update({
      where: { id: params.id },
      data: {
        name: body.name,
        description: body.description === undefined ? undefined : body.description || null,
        price: body.price,
        cost: body.cost,
        categoryId: body.categoryId,
        active: body.archived === false ? true : body.active,
        archived: body.archived,
        recipes: body.recipes?.length ? { create: body.recipes } : undefined,
      },
      include: { recipes: true },
    });

    const changes: string[] = [];
    if (body.price !== undefined && !before.price.equals(item.price)) {
      changes.push(`price ${before.price.toFixed(2)} → ${item.price.toFixed(2)}`);
    }
    if (body.active !== undefined && before.active !== item.active) {
      changes.push(item.active ? "enabled" : "disabled");
    }
    if (body.archived === false && before.archived) changes.push("restored");
    if (body.recipes) changes.push(`recipe (${body.recipes.length} ingredients)`);
    if (body.name && body.name !== before.name) changes.push(`renamed from ${before.name}`);

    await audit(
      {
        userId: session.user.id,
        action: "menu.update",
        entity: "MenuItem",
        entityId: item.id,
        summary: `Updated ${item.name}${changes.length ? `: ${changes.join(", ")}` : ""}`,
      },
      tx,
    );
    return item;
  });
});

export const DELETE = route<{ id: string }>("menu:edit", async ({ params, session }) => {
  const item = await prisma.menuItem.findUniqueOrThrow({
    where: { id: params.id },
    include: { _count: { select: { orderItems: true } } },
  });

  // Sold items stay for order history; archive instead of deleting.
  if (item._count.orderItems > 0) {
    await prisma.menuItem.update({
      where: { id: item.id },
      data: { archived: true, active: false },
    });
  } else {
    await prisma.menuItem.delete({ where: { id: item.id } });
  }

  const archived = item._count.orderItems > 0;
  await audit({
    userId: session.user.id,
    action: archived ? "menu.archive" : "menu.delete",
    entity: "MenuItem",
    entityId: item.id,
    summary: `${archived ? "Archived" : "Deleted"} ${item.name}`,
  });
  return { ok: true, archived };
});
