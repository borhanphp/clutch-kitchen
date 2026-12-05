import { NextResponse } from "next/server";
import { parseBody, route } from "@/lib/api";
import { recordStockCount, stockCountSchema } from "@/lib/stock-count";

export const POST = route("inventory:edit", async ({ req, session }) => {
  const body = await parseBody(req, stockCountSchema);
  return NextResponse.json(await recordStockCount(body, session.user.id), { status: 201 });
});
