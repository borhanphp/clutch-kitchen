import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { PASSWORD_MIN, userSelect } from "@/lib/staff";
import { forgetUser } from "@/lib/user-cache";

const schema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    currentPassword: z.string().optional(),
    newPassword: z
      .string()
      .min(PASSWORD_MIN, `New password must be at least ${PASSWORD_MIN} characters`)
      .optional(),
  })
  .refine((b) => !b.newPassword || b.currentPassword, {
    message: "Enter your current password",
    path: ["currentPassword"],
  });

export const PATCH = route(null, async ({ req, session }) => {
  const body = await parseBody(req, schema);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.user.id } });

  let passwordHash: string | undefined;
  if (body.newPassword) {
    const ok = await bcrypt.compare(body.currentPassword!, user.passwordHash);
    if (!ok) throw new ApiError(400, "Current password is incorrect");
    passwordHash = await bcrypt.hash(body.newPassword, 12);
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { name: body.name, passwordHash },
    select: userSelect,
  });
  forgetUser(user.id);
  if (passwordHash) {
    await audit({
      userId: user.id,
      action: "account.password",
      entity: "User",
      entityId: user.id,
      summary: `${user.name} changed their password`,
    });
  }
  return updated;
});
