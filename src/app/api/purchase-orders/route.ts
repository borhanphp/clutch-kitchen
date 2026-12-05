import { NextResponse } from "next/server";
import { parseBody, route } from "@/lib/api";
import { createOrdersSchema, createPurchaseOrders } from "@/lib/purchase-orders";

export const POST = route("inventory:edit", async ({ req, session }) => {
  const body = await parseBody(req, createOrdersSchema);
  const orders = await createPurchaseOrders(body.orders, session.user.id);
  return NextResponse.json(
    orders.map((o) => ({ id: o.id, number: o.number })),
    { status: 201 },
  );
});
