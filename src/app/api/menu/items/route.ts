import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { menuItemSchema, validateRecipes } from "@/lib/menu";

export const POST = route("menu:edit", async ({ req, session }) => {
  const body = await parseBody(req, menuItemSchema);
  const item = await prisma.$transaction(async (tx) => {
    await validateRecipes(tx, body.recipes ?? []);
    const created = await tx.menuItem.create({
      data: {
        name: body.name,
        description: body.description || null,
        price: body.price,
        cost: body.cost ?? null,
        categoryId: body.categoryId,
        active: body.active ?? true,
        recipes: body.recipes?.length ? { create: body.recipes } : undefined,
      },
      include: { recipes: true },
    });
    await audit(
      {
        userId: session.user.id,
        action: "menu.create",
        entity: "MenuItem",
        entityId: created.id,
        summary: `Added ${created.name} at ${created.price.toFixed(2)}`,
      },
      tx,
    );
    return created;
  });
  return NextResponse.json(item, { status: 201 });
});
