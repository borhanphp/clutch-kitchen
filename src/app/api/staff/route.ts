import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { canManageUser } from "@/lib/permissions";
import { PASSWORD_MIN, userSelect } from "@/lib/staff";

export const GET = route("staff", async () =>
  prisma.user.findMany({ orderBy: { createdAt: "asc" }, select: userSelect }),
);

const schema = z.object({
  email: z.string().trim().email(),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`),
  role: z.nativeEnum(Role),
});

export const POST = route("staff", async ({ req, session }) => {
  const body = await parseBody(req, schema);
  if (!canManageUser(session.user.role, body.role)) {
    throw new ApiError(403, `You cannot create ${body.role.toLowerCase()} accounts`);
  }
  const user = await prisma.user.create({
    data: {
      email: body.email.toLowerCase(),
      name: body.name,
      passwordHash: await bcrypt.hash(body.password, 12),
      role: body.role,
    },
    select: userSelect,
  });
  await audit({
    userId: session.user.id,
    action: "staff.create",
    entity: "User",
    entityId: user.id,
    summary: `Created ${user.role.toLowerCase()} account for ${user.name} (${user.email})`,
  });
  return NextResponse.json(user, { status: 201 });
});
