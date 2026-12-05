import { parseBody, route } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { refundOrder, refundSchema } from "@/lib/refunds";

export const POST = route<{ id: string }>("orders:void", async ({ req, params, session }) => {
  const body = await parseBody(req, refundSchema);
  return refundOrder(params.id, body, session.user.id, await getSettings());
});
