import { parseBody, route } from "@/lib/api";
import { voidItem, voidItemSchema } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

// Cancelling food already sent to the kitchen needs the same permission as voiding an order.
export const POST = route<{ id: string; itemId: string }>("orders:void", async ({ req, params, session }) => {
  const body = await parseBody(req, voidItemSchema);
  return voidItem(params.id, params.itemId, body, session.user.id, await getSettings());
});
