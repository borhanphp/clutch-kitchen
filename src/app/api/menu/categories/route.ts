import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";

export const GET = route("menu:view", async () =>
  prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      items: {
        where: { archived: false },
        orderBy: { name: "asc" },
        include: { recipes: { include: { inventoryItem: true } } },
      },
    },
  }),
);

const schema = z.object({
  name: z.string().trim().min(1).max(60),
  sortOrder: z.number().int().optional(),
});

export const POST = route("menu:edit", async ({ req, session }) => {
  const body = await parseBody(req, schema);
  const max = await prisma.category.aggregate({ _max: { sortOrder: true } });
  const category = await prisma.category.create({
    data: { name: body.name, sortOrder: body.sortOrder ?? (max._max.sortOrder ?? 0) + 1 },
  });
  await audit({
    userId: session.user.id,
    action: "category.create",
    entity: "Category",
    entityId: category.id,
    summary: `Created category ${category.name}`,
  });
  return NextResponse.json(category, { status: 201 });
});
