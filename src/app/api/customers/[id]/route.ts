import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { customerSchema, phoneKey } from "@/lib/customers";

export const PATCH = route<{ id: string }>("pos", async ({ req, params, session }) => {
  const body = await parseBody(req, customerSchema);
  const key = phoneKey(body.phone);
  const clash = await prisma.customer.findFirst({ where: { phoneKey: key, id: { not: params.id } }, select: { name: true, phone: true } });
  if (clash) throw new ApiError(409, `That phone already belongs to ${clash.name ?? clash.phone}`);
  const customer = await prisma.customer.update({ where: { id: params.id }, data: { ...body, phoneKey: key } });
  await audit({
    userId: session.user.id,
    action: "customer.update",
    entity: "Customer",
    entityId: customer.id,
    summary: `Updated customer ${customer.name ?? "(no name)"}`,
  });
  return customer;
});

/** Removes a guest's details (for example when they ask to be forgotten). Their orders stay, unlinked. */
export const DELETE = route<{ id: string }>("orders:void", async ({ params, session }) => {
  const customer = await prisma.customer.findUnique({ where: { id: params.id } });
  if (!customer) throw new ApiError(404, "Customer not found");
  await prisma.customer.delete({ where: { id: params.id } });
  await audit({
    userId: session.user.id,
    action: "customer.delete",
    entity: "Customer",
    entityId: params.id,
    // No phone in the log: the point of deleting is to forget it.
    summary: `Deleted a customer record${customer.name ? ` (${customer.name})` : ""}`,
  });
  return { ok: true };
});
