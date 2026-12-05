import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { tableSchema } from "@/lib/tables";

export const POST = route("tables:edit", async ({ req, session }) => {
  const body = await parseBody(req, tableSchema);
  const last = await prisma.diningTable.aggregate({ _max: { sortOrder: true } });
  const table = await prisma.diningTable.create({
    data: {
      name: body.name,
      seats: body.seats ?? 4,
      area: body.area || null,
      sortOrder: body.sortOrder ?? (last._max.sortOrder ?? 0) + 1,
    },
  });
  await audit({
    userId: session.user.id,
    action: "table.create",
    entity: "DiningTable",
    entityId: table.id,
    summary: `Added table ${table.name} (${table.seats} seats${table.area ? `, ${table.area}` : ""})`,
  });
  return NextResponse.json(table, { status: 201 });
});
