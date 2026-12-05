import { NextResponse } from "next/server";
import { parseBody, route } from "@/lib/api";
import { can } from "@/lib/permissions";
import { cashMovementSchema, recordCashMovement, shiftForUser } from "@/lib/shifts";

export const POST = route<{ id: string }>("pos", async ({ req, params, session }) => {
  const body = await parseBody(req, cashMovementSchema);
  await shiftForUser(params.id, session.user.id, can(session.user.role, "reports:full"));
  const movement = await recordCashMovement(params.id, session.user.id, body);
  return NextResponse.json(movement, { status: 201 });
});
