import { z } from "zod";
import { prisma, type Db } from "@/lib/prisma";

// A menu item can be switched off, or priced differently, in one branch.
// No BranchMenuItem row means the item is sold there at its menu price.

export type BranchOverride = { available: boolean; price: number | null };

export const branchMenuSchema = z.object({
  available: z.boolean(),
  // null clears the override so the menu price applies.
  price: z.number().nonnegative().max(1_000_000).nullable(),
});

export async function branchOverrides(
  branchId: string,
  menuItemIds?: string[],
  db: Db = prisma,
): Promise<Map<string, BranchOverride>> {
  const rows = await db.branchMenuItem.findMany({
    where: { branchId, ...(menuItemIds ? { menuItemId: { in: menuItemIds } } : {}) },
    select: { menuItemId: true, available: true, price: true },
  });
  return new Map(rows.map((r) => [r.menuItemId, { available: r.available, price: r.price == null ? null : Number(r.price) }]));
}

export const availableIn = (o: BranchOverride | undefined) => o?.available !== false;

export const priceIn = (menuPrice: number, o: BranchOverride | undefined) => o?.price ?? menuPrice;
