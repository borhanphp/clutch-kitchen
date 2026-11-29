import { parseBody, route } from "@/lib/api";
import { voidOrder, voidOrderSchema } from "@/lib/orders";

export const POST = route<{ id: string }>("orders:void", async ({ req, params, session }) => {
  const body = await parseBody(req, voidOrderSchema);
  return voidOrder(params.id, body, session.user.id);
});
