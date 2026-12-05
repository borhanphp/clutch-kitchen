import { parseBody, route } from "@/lib/api";
import { updateOrderSchema, updatePurchaseOrder } from "@/lib/purchase-orders";

export const PATCH = route<{ id: string }>("inventory:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, updateOrderSchema);
  return updatePurchaseOrder(params.id, body, session.user.id);
});
