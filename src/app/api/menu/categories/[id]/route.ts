import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { countOf } from "@/lib/format";

const schema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  sortOrder: z.number().int().optional(),
});

export const PATCH = route<{ id: string }>("menu:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, schema);
  const category = await prisma.category.update({ where: { id: params.id }, data: body });
  await audit({
    userId: session.user.id,
    action: "category.update",
    entity: "Category",
    entityId: category.id,
    summary: `Updated category ${category.name}`,
  });
  return category;
});

export const DELETE = route<{ id: string }>("menu:edit", async ({ params, session }) => {
  const category = await prisma.category.findUniqueOrThrow({
    where: { id: params.id },
    include: { _count: { select: { items: true } } },
  });
  if (category._count.items > 0) {
    throw new ApiError(
      409,
      `${category.name} still has ${countOf(category._count.items, "item", "items")}, including archived ones. Move them to another category first.`,
    );
  }
  await prisma.category.delete({ where: { id: params.id } });
  await audit({
    userId: session.user.id,
    action: "category.delete",
    entity: "Category",
    entityId: params.id,
    summary: `Deleted category ${category.name}`,
  });
  return { ok: true };
});
