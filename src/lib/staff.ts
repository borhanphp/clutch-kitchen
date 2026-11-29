import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api";

export const PASSWORD_MIN = 8;

export const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  active: true,
  createdAt: true,
} as const;

export async function assertOwnerRemains(tx: Prisma.TransactionClient, excludingId: string) {
  const owners = await tx.user.count({
    where: { role: "OWNER", active: true, id: { not: excludingId } },
  });
  if (owners === 0) throw new ApiError(409, "At least one active owner must remain");
}

