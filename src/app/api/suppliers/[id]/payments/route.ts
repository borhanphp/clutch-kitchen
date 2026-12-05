import { NextResponse } from "next/server";
import { parseBody, route } from "@/lib/api";
import { recordSupplierPayment, supplierPaymentSchema } from "@/lib/supplier-dues";

export const POST = route<{ id: string }>("suppliers", async ({ req, params, session }) => {
  const body = await parseBody(req, supplierPaymentSchema);
  const payment = await recordSupplierPayment(params.id, body, session.user.id);
  return NextResponse.json(payment, { status: 201 });
});
