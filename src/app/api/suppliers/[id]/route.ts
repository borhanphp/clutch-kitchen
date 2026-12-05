import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { supplierSchema } from "@/lib/suppliers";

const patchSchema = supplierSchema.partial().extend({ active: z.boolean().optional() });

export const PATCH = route<{ id: string }>("suppliers", async ({ req, params, session }) => {
  const body = await parseBody(req, patchSchema);
  const before = await prisma.supplier.findUniqueOrThrow({ where: { id: params.id }, select: { openingBalance: true } });
  const supplier = await prisma.supplier.update({ where: { id: params.id }, data: body });
  const opening =
    body.openingBalance !== undefined && !before.openingBalance.equals(supplier.openingBalance)
      ? ` (opening balance ${before.openingBalance.toFixed(2)} → ${supplier.openingBalance.toFixed(2)})`
      : "";
  await audit({
    userId: session.user.id,
    action: "supplier.update",
    entity: "Supplier",
    entityId: supplier.id,
    summary: `Updated supplier ${supplier.name}${opening}${body.active !== undefined ? (body.active ? " (reactivated)" : " (deactivated)") : ""}`,
  });
  return supplier;
});

export const DELETE = route<{ id: string }>("suppliers", async ({ params, session }) => {
  const supplier = await prisma.supplier.findUniqueOrThrow({
    where: { id: params.id },
    include: { _count: { select: { purchases: true, payments: true, purchaseOrders: true } } },
  });
  // Keep suppliers with delivery, payment or order history (or money owed); just hide them.
  const deactivated =
    supplier._count.purchases > 0 ||
    supplier._count.payments > 0 ||
    supplier._count.purchaseOrders > 0 ||
    Number(supplier.openingBalance) > 0;
  if (deactivated) {
    await prisma.supplier.update({ where: { id: supplier.id }, data: { active: false } });
  } else {
    await prisma.supplier.delete({ where: { id: supplier.id } });
  }
  await audit({
    userId: session.user.id,
    action: deactivated ? "supplier.deactivate" : "supplier.delete",
    entity: "Supplier",
    entityId: supplier.id,
    summary: `${deactivated ? "Deactivated" : "Deleted"} supplier ${supplier.name}`,
  });
  return { ok: true, deactivated };
});
