import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { customerSchema, phoneKey, searchCustomers } from "@/lib/customers";

export const GET = route("pos", async ({ req }) => searchCustomers(req.nextUrl.searchParams.get("q") ?? ""));

/** Adds a guest; if the phone is already known, returns that guest instead of a duplicate. */
export const POST = route("pos", async ({ req, session }) => {
  const body = await parseBody(req, customerSchema);
  const key = phoneKey(body.phone);
  const existing = await prisma.customer.findUnique({ where: { phoneKey: key } });
  if (existing) return { ...existing, existing: true };
  try {
    const customer = await prisma.customer.create({ data: { ...body, phoneKey: key } });
    await audit({
      userId: session.user.id,
      action: "customer.create",
      entity: "Customer",
      entityId: customer.id,
      summary: `Added customer ${customer.name ?? "(no name)"}`,
    });
    return NextResponse.json({ ...customer, existing: false }, { status: 201 });
  } catch (e) {
    // Two tills added the same phone at once: hand back the one that won.
    const raced = await prisma.customer.findUnique({ where: { phoneKey: key } });
    if (raced) return { ...raced, existing: true };
    throw e;
  }
});
