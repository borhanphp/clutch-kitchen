import { z } from "zod";
import { KitchenStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";

const schema = z.object({ status: z.nativeEnum(KitchenStatus) });

export const PATCH = route<{ id: string }>("kitchen", async ({ req, params }) => {
  const { status } = await parseBody(req, schema);
  const { count } = await prisma.order.updateMany({
    where: { id: params.id, status: "COMPLETED" },
    data: { kitchenStatus: status },
  });
  if (count === 0) throw new ApiError(404, "Order not found or voided");
  return { ok: true };
});
