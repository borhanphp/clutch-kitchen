import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { branchSchema, branchSelect, createBranch } from "@/lib/branches";

export const GET = route("branches", async () =>
  prisma.branch.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: branchSelect }),
);

export const POST = route("branches", async ({ req, session }) => {
  const body = await parseBody(req, branchSchema);
  const branch = await prisma.$transaction(async (tx) => {
    const created = await createBranch(tx, body);
    await audit(
      {
        userId: session.user.id,
        action: "branch.create",
        entity: "Branch",
        entityId: created.id,
        branchId: created.id,
        summary: `Opened branch ${created.name} (${created.code})`,
      },
      tx,
    );
    return created;
  });
  return NextResponse.json(branch, { status: 201 });
});
