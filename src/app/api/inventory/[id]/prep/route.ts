import { parseBody, route } from "@/lib/api";
import { makeBatch, makeBatchSchema } from "@/lib/prep";
import { getSettings } from "@/lib/settings";

// Making a batch is kitchen work, so anyone who may record usage may record it.
export const POST = route<{ id: string }>("inventory:usage", async ({ req, params, session }) => {
  const body = await parseBody(req, makeBatchSchema);
  return makeBatch(params.id, body, session.user.id, await getSettings());
});
