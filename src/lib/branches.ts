import { z } from "zod";
import type { Tx } from "@/lib/prisma";
import { ApiError } from "@/lib/api";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const branchSchema = z.object({
  name: z.string().trim().min(1, "Give the branch a name").max(60),
  // Printed on receipts and in order numbers (DHN-1091).
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,6}$/, "Use 2–6 letters or digits for the code"),
  address: text(200),
  phone: text(30),
  receiptFooter: text(300),
  acceptsOnline: z.boolean().default(true),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});

export type BranchInput = z.infer<typeof branchSchema>;

export const branchSelect = {
  id: true,
  name: true,
  code: true,
  address: true,
  phone: true,
  receiptFooter: true,
  acceptsOnline: true,
  active: true,
  sortOrder: true,
  createdAt: true,
} as const;

/** Creates a branch with an empty stock row for every ingredient, costed at the organization's average. */
export async function createBranch(tx: Tx, input: BranchInput) {
  const branch = await tx.branch.create({ data: input, select: branchSelect });
  const [items, costs] = await Promise.all([
    tx.inventoryItem.findMany({ select: { id: true } }),
    tx.branchStock.groupBy({ by: ["inventoryItemId"], _avg: { unitCost: true } }),
  ]);
  const avg = new Map(costs.map((c) => [c.inventoryItemId, c._avg.unitCost ?? 0]));
  if (items.length) {
    await tx.branchStock.createMany({
      data: items.map((i) => ({ branchId: branch.id, inventoryItemId: i.id, quantity: 0, unitCost: avg.get(i.id) ?? 0 })),
    });
  }
  return branch;
}

/** Updates a branch; closing one needs no open bills or cash drawers there and another branch left open. */
export async function updateBranch(tx: Tx, id: string, input: BranchInput) {
  const before = await tx.branch.findUnique({ where: { id }, select: branchSelect });
  if (!before) throw new ApiError(404, "Branch not found");
  if (before.active && !input.active) {
    const [others, openOrders, openShifts, transfers] = await Promise.all([
      tx.branch.count({ where: { active: true, id: { not: id } } }),
      tx.order.count({ where: { branchId: id, status: "OPEN" } }),
      tx.shift.count({ where: { branchId: id, closedAt: null } }),
      tx.stockTransfer.count({ where: { status: "SENT", OR: [{ fromBranchId: id }, { toBranchId: id }] } }),
    ]);
    if (!others) throw new ApiError(409, "Keep at least one branch open");
    if (openOrders) throw new ApiError(409, `Settle or void the ${openOrders} open bill(s) in this branch first`);
    if (openShifts) throw new ApiError(409, "Close the open cash drawer shift(s) in this branch first");
    if (transfers) throw new ApiError(409, "Receive or cancel the stock transfers in transit for this branch first");
  }
  const after = await tx.branch.update({ where: { id }, data: input, select: branchSelect });
  return { before, after };
}
