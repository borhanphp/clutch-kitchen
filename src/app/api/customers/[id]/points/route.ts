import { parseBody, route } from "@/lib/api";
import { adjustPoints, adjustPointsSchema } from "@/lib/loyalty";

/** Manual correction of a guest's points (goodwill, fixing a mistake). Managers only. */
export const POST = route<{ id: string }>("reports:full", async ({ req, params, session }) => {
  const body = await parseBody(req, adjustPointsSchema);
  const customer = await adjustPoints(params.id, body, session.user.id);
  return { points: customer.points };
});
