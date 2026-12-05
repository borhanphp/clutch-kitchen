import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { payOrder, payOrderSchema } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

export const POST = route<{ id: string }>("pos", async ({ req, params, session }) => {
  const body = await parseBody(req, payOrderSchema);
  const order = await payOrder(params.id, body, session.user.id, await getSettings());
  if (order.discount.gt(0)) {
    await audit({
      userId: session.user.id,
      action: "order.discount",
      entity: "Order",
      entityId: order.id,
      summary: `Discount of ${order.discount.toFixed(2)} on order #${order.orderNumber}`,
    });
  }
  return order;
});
