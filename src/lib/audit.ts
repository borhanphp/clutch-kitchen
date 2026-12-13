import { prisma, type Db } from "@/lib/prisma";
import { currentBranchId, NoBranchError } from "@/lib/branch";

type Entry = { userId: string; action: string; entity: string; entityId?: string; summary: string; branchId?: string | null };

/**
 * Records who did what. The entry is tagged with the branch the user was working in, unless the
 * caller names one (or null for organization-wide changes such as settings).
 */
export async function audit(entry: Entry, db: Db = prisma) {
  const branchId = entry.branchId !== undefined ? entry.branchId : await workingBranch();
  return db.auditLog.create({ data: { ...entry, branchId } });
}

async function workingBranch(): Promise<string | null> {
  try {
    return await currentBranchId();
  } catch (e) {
    // Outside a request (scripts) or for a user with no branch, the entry belongs to no branch.
    if (e instanceof NoBranchError) return null;
    if (e instanceof Error && /outside a request scope|cookies/i.test(e.message)) return null;
    throw e;
  }
}
