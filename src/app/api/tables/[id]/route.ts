import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { tableSchema } from "@/lib/tables";

const patchSchema = tableSchema.partial();

export const PATCH = route<{ id: string }>("tables:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, patchSchema);
  const table = await prisma.diningTable.update({
    where: { id: params.id },
    data: { ...body, area: body.area === undefined ? undefined : body.area || null },
  });
  await audit({
    userId: session.user.id,
    action: "table.update",
    entity: "DiningTable",
    entityId: table.id,
    summary: `Updated table ${table.name}`,
  });
  return table;
});

// Tables with order history are hidden rather than deleted, so old orders keep their table.
export const DELETE = route<{ id: string }>("tables:edit", async ({ params, session }) => {
  const table = await prisma.diningTable.findUniqueOrThrow({
    where: { id: params.id },
    include: { _count: { select: { orders: true } } },
  });
  const open = await prisma.order.count({ where: { tableId: table.id, status: "OPEN" } });
  if (open) throw new ApiError(409, `${table.name} has an open tab. Pay or void it first.`);

  const archived = table._count.orders > 0;
  if (archived) {
    // Free the name so a new table can use it.
    await prisma.diningTable.update({
      where: { id: table.id },
      data: { active: false, name: `${table.name} (removed ${table.id.slice(-4)})` },
    });
  } else {
    await prisma.diningTable.delete({ where: { id: table.id } });
  }
  await audit({
    userId: session.user.id,
    action: "table.delete",
    entity: "DiningTable",
    entityId: table.id,
    summary: `Removed table ${table.name}`,
  });
  return { ok: true, archived };
});
