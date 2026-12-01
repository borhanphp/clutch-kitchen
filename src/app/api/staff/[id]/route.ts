import { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { canManageUser } from "@/lib/permissions";
import { assertOwnerRemains, PASSWORD_MIN, userSelect } from "@/lib/staff";
import { forgetUser } from "@/lib/user-cache";

const schema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  role: z.nativeEnum(Role).optional(),
  active: z.boolean().optional(),
  password: z
    .string()
    .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`)
    .optional(),
});

export const PATCH = route<{ id: string }>("staff", async ({ req, params, session }) => {
  const body = await parseBody(req, schema);
  const actor = session.user;

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUniqueOrThrow({ where: { id: params.id } });
    const self = target.id === actor.id;

    if (self && (body.role !== undefined || body.active !== undefined)) {
      throw new ApiError(403, "You cannot change your own role or status");
    }
    if (self && body.password) {
      throw new ApiError(400, "Change your own password from the Account page");
    }
    if (!self && !canManageUser(actor.role, target.role)) {
      throw new ApiError(403, `You cannot modify ${target.role.toLowerCase()} accounts`);
    }
    if (body.role && !canManageUser(actor.role, body.role)) {
      throw new ApiError(403, `You cannot assign the ${body.role.toLowerCase()} role`);
    }

    const losingOwner =
      target.role === "OWNER" &&
      ((body.role && body.role !== "OWNER") || body.active === false);
    if (losingOwner) await assertOwnerRemains(tx, target.id);

    const user = await tx.user.update({
      where: { id: target.id },
      data: {
        name: body.name,
        role: body.role,
        active: body.active,
        passwordHash: body.password ? await bcrypt.hash(body.password, 12) : undefined,
      },
      select: userSelect,
    });
    forgetUser(user.id);

    const changes: string[] = [];
    if (body.role && body.role !== target.role) changes.push(`role ${target.role} → ${body.role}`);
    if (body.active !== undefined && body.active !== target.active) {
      changes.push(body.active ? "reactivated" : "deactivated");
    }
    if (body.password) changes.push("password reset");
    if (body.name && body.name !== target.name) changes.push(`renamed from ${target.name}`);

    await audit(
      {
        userId: actor.id,
        action: "staff.update",
        entity: "User",
        entityId: user.id,
        summary: `Updated ${user.name}${changes.length ? `: ${changes.join(", ")}` : ""}`,
      },
      tx,
    );
    return user;
  });
});

export const DELETE = route<{ id: string }>("staff", async ({ params, session }) => {
  const actor = session.user;
  if (params.id === actor.id) throw new ApiError(400, "You cannot delete your own account");

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUniqueOrThrow({
      where: { id: params.id },
      include: { _count: { select: { orders: true, expenses: true, purchases: true } } },
    });
    if (!canManageUser(actor.role, target.role)) {
      throw new ApiError(403, `You cannot delete ${target.role.toLowerCase()} accounts`);
    }
    const { orders, expenses, purchases } = target._count;
    if (orders + expenses + purchases > 0) {
      throw new ApiError(
        409,
        `${target.name} has sales or expense history. Deactivate the account instead so records stay intact.`,
      );
    }
    if (target.role === "OWNER") await assertOwnerRemains(tx, target.id);

    await tx.user.delete({ where: { id: target.id } });
    forgetUser(target.id);
    await audit(
      {
        userId: actor.id,
        action: "staff.delete",
        entity: "User",
        entityId: target.id,
        summary: `Deleted account ${target.name} (${target.email})`,
      },
      tx,
    );
    return { ok: true };
  });
});
