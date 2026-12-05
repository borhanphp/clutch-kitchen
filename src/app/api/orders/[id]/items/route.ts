import { parseBody, route } from "@/lib/api";
import { addItems, addItemsSchema } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

// Sends another round on an open tab to the kitchen.
export const POST = route<{ id: string }>("pos", async ({ req, params, session }) => {
  const body = await parseBody(req, addItemsSchema);
  return addItems(params.id, body, session.user.id, await getSettings());
});
