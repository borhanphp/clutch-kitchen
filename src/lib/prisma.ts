import type { ITXClientDenyList } from "@prisma/client/runtime/library";
import { Prisma } from "@prisma/client";
import { rootPrisma } from "@/lib/prisma-root";
import { scopeArgs } from "@/lib/tenant-scope";
import { currentOrgId } from "@/lib/tenant";

// Every query through this client is limited to the current request's organization: reads,
// updates and deletes get `organizationId` added to their filter, and created rows (nested ones
// included) are stamped with it. Raw SQL ($queryRaw) is not rewritten and must filter by hand.
export const prisma = rootPrisma.$extends({
  name: "tenant-scope",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const orgId = await currentOrgId();
        return query(scopeArgs(model, operation, args as Record<string, unknown>, orgId) as typeof args);
      },
    },
  },
});

export type ScopedPrisma = typeof prisma;
/** The client inside prisma.$transaction(async (tx) => …). */
export type Tx = Omit<ScopedPrisma, ITXClientDenyList>;
/** Either the client or a transaction, for helpers that work in both. */
export type Db = ScopedPrisma | Tx;

const LOCKABLE = new Set(["Order", "DiningTable", "Customer", "PurchaseOrder", "Shift", "User"]);
type Lockable = "Order" | "DiningTable" | "Customer" | "PurchaseOrder" | "Shift" | "User";

/**
 * SELECT … FOR UPDATE on one row of the current organization. Raw SQL skips the tenant filter,
 * so locks go through here. Returns false when the row does not exist in this organization.
 */
export async function lockRow(tx: Tx, table: Lockable, id: string): Promise<boolean> {
  if (!LOCKABLE.has(table)) throw new Error(`Cannot lock ${table}`);
  const orgId = await currentOrgId();
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id} AND "organizationId" = ${orgId} FOR UPDATE`;
  return rows.length > 0;
}
