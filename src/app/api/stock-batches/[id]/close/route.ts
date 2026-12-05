import { parseBody, route } from "@/lib/api";
import { closeBatch, closeBatchSchema } from "@/lib/expiry";

export const POST = route<{ id: string }>("inventory:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, closeBatchSchema);
  return closeBatch(params.id, body, session.user.id);
});
