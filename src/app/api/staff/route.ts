import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { canManageUser } from "@/lib/permissions";
import { branchIdsSchema, PASSWORD_MIN, setUserBranches, userSelect } from "@/lib/staff";
import { currentBranchId } from "@/lib/branch";
import { hasLogin, loginColumns, loginFieldsSchema, loginLabel } from "@/lib/login-id";

export const GET = route("staff", async () =>
  prisma.user.findMany({ orderBy: { createdAt: "asc" }, select: userSelect }),
);

const schema = loginFieldsSchema
  .extend({
    name: z.string().trim().min(1).max(80),
    password: z.string().min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`),
    role: z.nativeEnum(Role),
    // Not used for owners, who have every branch. Defaults to the branch the creator is working in.
    branchIds: branchIdsSchema.optional(),
  })
  .refine(hasLogin, "Give an email, mobile number or username to sign in with");

export const POST = route("staff", async ({ req, session }) => {
  const body = await parseBody(req, schema);
  if (!canManageUser(session.user.role, body.role)) {
    throw new ApiError(403, `You cannot create ${body.role.toLowerCase()} accounts`);
  }
  const passwordHash = await bcrypt.hash(body.password, 12);
  const branchIds = body.branchIds?.length ? body.branchIds : [await currentBranchId()];
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: { ...loginColumns(body), name: body.name, passwordHash, role: body.role },
      select: { id: true },
    });
    if (body.role !== "OWNER") await setUserBranches(tx, created.id, branchIds, session.user);
    return tx.user.findUniqueOrThrow({ where: { id: created.id }, select: userSelect });
  });
  await audit({
    userId: session.user.id,
    action: "staff.create",
    entity: "User",
    entityId: user.id,
    summary: `Created ${user.role.toLowerCase()} account for ${user.name} (${loginLabel(user)})`,
  });
  return NextResponse.json(user, { status: 201 });
});
