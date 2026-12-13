import { parseBody, route } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { sendTransfer, sendTransferSchema } from "@/lib/transfers";

export const POST = route("inventory:edit", async ({ req, session }) => {
  const body = await parseBody(req, sendTransferSchema);
  const transfer = await sendTransfer(body, session.user.id, await getSettings());
  return { id: transfer.id, number: transfer.number };
});
