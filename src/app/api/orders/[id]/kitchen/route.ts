import { z } from "zod";
import { KitchenStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { syncKitchenStatus } from "@/lib/orders";

// A ticket is one round of an order; without a round the whole order moves.
const schema = z.object({ status: z.nativeEnum(KitchenStatus), round: z.number().int().positive().optional() });

export const PATCH = route<{ id: string }>("kitchen", async ({ req, params }) => {
  const { status, round } = await parseBody(req, schema);
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: params.id }, select: { status: true } });
    if (!order || order.status === "VOIDED") throw new ApiError(404, "Order not found or voided");
    const { count } = await tx.orderItem.updateMany({
      where: { orderId: params.id, voidedAt: null, ...(round ? { round } : {}) },
      data: { kitchenStatus: status },
    });
    if (count === 0) throw new ApiError(404, "Nothing on this ticket to update");
    await syncKitchenStatus(tx, params.id);
    return { ok: true };
  });
});
