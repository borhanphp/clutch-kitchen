import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { explicitScope } from "@/lib/tenant";

// The branch a request works in. Orders, tables, cash, stock and purchases always belong to one.
// The cookie only picks among branches the signed-in user may use; it can never widen access.
export const BRANCH_COOKIE = "ck-branch";

export type BranchRef = { id: string; name: string; code: string };

export class NoBranchError extends Error {
  constructor(message = "No branch is available for this account") {
    super(message);
  }
}

const SELECT = { id: true, name: true, code: true } as const;

/** Active branches the signed-in user may work in: every branch for owners, assigned ones otherwise. */
export const getUserBranches = cache(async (): Promise<BranchRef[]> => {
  const session = await getSession();
  if (!session) return [];
  return prisma.branch.findMany({
    where: {
      active: true,
      ...(session.user.role === "OWNER" ? {} : { users: { some: { userId: session.user.id } } }),
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: SELECT,
  });
});

export const currentBranch = cache(async (): Promise<BranchRef> => {
  const explicit = explicitScope();
  if (explicit?.branchId) {
    const branch = await prisma.branch.findUnique({ where: { id: explicit.branchId }, select: SELECT });
    if (!branch) throw new NoBranchError(`Branch ${explicit.branchId} not found`);
    return branch;
  }
  const branches = await getUserBranches();
  if (branches.length === 0) throw new NoBranchError();
  const wanted = (await cookies()).get(BRANCH_COOKIE)?.value;
  return branches.find((b) => b.id === wanted) ?? branches[0];
});

export async function currentBranchId(): Promise<string> {
  return (await currentBranch()).id;
}

/** A `where` fragment limiting rows to some branches; empty means every branch of the organization. */
export type BranchWhere = { branchId?: string | { in: string[] } };

export type BranchView = {
  // A branch id, or "all".
  selected: string;
  where: BranchWhere;
  branches: BranchRef[];
  // The user may see more than one branch, so reports offer "All branches".
  canAll: boolean;
};

/**
 * Which branch a report or history page shows, from its `?branch=` parameter.
 * Defaults to the working branch; "all" covers every branch the user may see.
 */
export async function branchView(param: string | null | undefined): Promise<BranchView> {
  const [branches, session] = await Promise.all([getUserBranches(), getSession()]);
  const canAll = branches.length > 1;
  if (param === "all" && canAll) {
    // Owners see the organization's records that belong to no branch (some expenses) as well.
    const where: BranchWhere = session?.user.role === "OWNER" ? {} : { branchId: { in: branches.map((b) => b.id) } };
    return { selected: "all", where, branches, canAll };
  }
  const chosen = branches.find((b) => b.id === param) ?? (await currentBranch());
  return { selected: chosen.id, where: { branchId: chosen.id }, branches, canAll };
}

/** True once the organization runs more than one open branch: order numbers then carry the branch code. */
export const isMultiBranch = cache(async (): Promise<boolean> => (await prisma.branch.count({ where: { active: true } })) > 1);

/**
 * Whether the signed-in user may touch a record of this branch. Owners may touch every branch and
 * the organization-wide records (branchId null); others only the branches they are assigned to.
 */
export async function canUseBranch(branchId: string | null): Promise<boolean> {
  const session = await getSession();
  if (!session) return false;
  if (session.user.role === "OWNER") return true;
  if (!branchId) return false;
  return (await getUserBranches()).some((b) => b.id === branchId);
}
