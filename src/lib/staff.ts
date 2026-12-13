import type { Role } from "@prisma/client";
import { z } from "zod";
import { ApiError } from "@/lib/api";
import type { Tx } from "@/lib/prisma";

export const PASSWORD_MIN = 8;

export const userSelect = {
  id: true,
  email: true,
  phone: true,
  username: true,
  name: true,
  role: true,
  active: true,
  createdAt: true,
  branches: { select: { branchId: true } },
} as const;

export async function assertOwnerRemains(tx: Tx, excludingId: string) {
  const owners = await tx.user.count({
    where: { role: "OWNER", active: true, id: { not: excludingId } },
  });
  if (owners === 0) throw new ApiError(409, "At least one active owner must remain");
}


export const branchIdsSchema = z.array(z.string().min(1)).max(200);

/**
 * Sets which branches a manager or cashier may work in. Owners always have every branch.
 * A manager can only hand out (or take away) branches they have themselves; others stay as they were.
 */
export async function setUserBranches(
  tx: Tx,
  userId: string,
  requested: string[],
  actor: { id: string; role: Role },
) {
  const wanted = [...new Set(requested)];
  const found = await tx.branch.findMany({ where: { id: { in: wanted } }, select: { id: true } });
  if (found.length !== wanted.length) throw new ApiError(400, "A branch in the list no longer exists. Refresh the page.");

  let allowed: Set<string> | null = null;
  if (actor.role !== "OWNER") {
    const mine = await tx.userBranch.findMany({ where: { userId: actor.id }, select: { branchId: true } });
    allowed = new Set(mine.map((b) => b.branchId));
    if (wanted.some((id) => !allowed!.has(id))) throw new ApiError(403, "You can only give access to your own branches");
  }
  const current = await tx.userBranch.findMany({ where: { userId }, select: { branchId: true } });
  const remove = current.map((c) => c.branchId).filter((id) => !wanted.includes(id) && (!allowed || allowed.has(id)));
  const add = wanted.filter((id) => !current.some((c) => c.branchId === id));
  if (remove.length) await tx.userBranch.deleteMany({ where: { userId, branchId: { in: remove } } });
  if (add.length) await tx.userBranch.createMany({ data: add.map((branchId) => ({ userId, branchId })) });
  const left = await tx.userBranch.count({ where: { userId } });
  if (left === 0) throw new ApiError(400, "Give access to at least one branch");
  return { added: add.length, removed: remove.length };
}
