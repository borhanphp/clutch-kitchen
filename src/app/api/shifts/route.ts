import { NextResponse } from "next/server";
import { parseBody, route } from "@/lib/api";
import { openShift, openShiftSchema } from "@/lib/shifts";

export const POST = route("pos", async ({ req, session }) => {
  const body = await parseBody(req, openShiftSchema);
  const shift = await openShift(session.user.id, body);
  return NextResponse.json(shift, { status: 201 });
});
