import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { acceptOnlineOrder, voidOrder } from "@/lib/orders";
import { canUseBranch } from "@/lib/branch";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept") }),
  z.object({ action: z.literal("reject"), reason: z.string().trim().min(1, "Give the guest a reason").max(200) }),
]);

export const PATCH = route<{ id: string }>("pos", async ({ req, params, session }) => {
  const body = await parseBody(req, schema);
  const order = await prisma.order.findUnique({ where: { id: params.id }, select: { source: true, branchId: true, acceptedAt: true } });
  if (!order || order.source !== "STOREFRONT" || !(await canUseBranch(order.branchId))) throw new ApiError(404, "Online order not found");
  if (body.action === "accept") return acceptOnlineOrder(params.id, session.user.id);
  // Rejecting puts the stock back; the reason is shown on the guest's tracking page.
  return voidOrder(params.id, { reason: body.reason, restock: true }, session.user.id);
});
