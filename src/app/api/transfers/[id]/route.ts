import { z } from "zod";
import { parseBody, route } from "@/lib/api";
import { cancelTransfer, receiveTransfer, receiveTransferSchema } from "@/lib/transfers";

const actionSchema = z.discriminatedUnion("action", [
  receiveTransferSchema.extend({ action: z.literal("receive") }),
  z.object({ action: z.literal("cancel") }),
]);

export const PATCH = route<{ id: string }>("inventory:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, actionSchema);
  const done =
    body.action === "receive"
      ? await receiveTransfer(params.id, { lines: body.lines, note: body.note }, session.user.id)
      : await cancelTransfer(params.id, session.user.id);
  return { id: done.id, status: done.status };
});
