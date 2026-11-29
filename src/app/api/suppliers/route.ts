import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { supplierSchema } from "@/lib/suppliers";

export const GET = route("inventory:view", async () =>
  prisma.supplier.findMany({ orderBy: { name: "asc" } }),
);

export const POST = route("suppliers", async ({ req, session }) => {
  const body = await parseBody(req, supplierSchema);
  const supplier = await prisma.supplier.create({ data: body });
  await audit({
    userId: session.user.id,
    action: "supplier.create",
    entity: "Supplier",
    entityId: supplier.id,
    summary: `Added supplier ${supplier.name}`,
  });
  return NextResponse.json(supplier, { status: 201 });
});
