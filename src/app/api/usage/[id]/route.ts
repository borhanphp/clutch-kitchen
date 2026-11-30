import { route } from "@/lib/api";
import { reverseUsage } from "@/lib/usage";

// Undo a manual usage entry: ingredients go back into stock and the entry stays visible as undone.
export const DELETE = route<{ id: string }>("inventory:edit", async ({ params, session }) => {
  await reverseUsage(params.id, session.user.id);
  return { ok: true };
});
