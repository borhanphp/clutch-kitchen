import { parseBody, route } from "@/lib/api";
import { can } from "@/lib/permissions";
import { closeShift, closeShiftSchema, shiftForUser } from "@/lib/shifts";

export const POST = route<{ id: string }>("pos", async ({ req, params, session }) => {
  const body = await parseBody(req, closeShiftSchema);
  await shiftForUser(params.id, session.user.id, can(session.user.role, "reports:full"));
  return closeShift(params.id, session.user.id, body);
});
