import { parseBody, route } from "@/lib/api";
import { changeOrderStatus, orderActionSchema } from "@/lib/purchase-orders";

export const POST = route<{ id: string }>("inventory:edit", async ({ req, params, session }) => {
  const { action } = await parseBody(req, orderActionSchema);
  return changeOrderStatus(params.id, action, session.user.id);
});
