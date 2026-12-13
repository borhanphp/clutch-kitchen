import { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api";
import { round4 } from "@/lib/stock-math";
import type { Tx } from "@/lib/prisma";

export { round4 };


// Stock on hand and average cost are kept per branch in BranchStock. Items read with
// `withStock(branchId)` and passed through `flattenStock` look like they did before branches:
// `quantity` and `unitCost` sit on the item itself.

export function withStock(branchId: string) {
  return { stock: { where: { branchId }, select: { quantity: true, unitCost: true } } } as const;
}

type StockRow = { quantity: Prisma.Decimal; unitCost: Prisma.Decimal };
const ZERO = new Prisma.Decimal(0);

export function flattenStock<T extends { stock: StockRow[] }>(item: T): Omit<T, "stock"> & StockRow {
  const { stock, ...rest } = item;
  return { ...rest, quantity: stock[0]?.quantity ?? ZERO, unitCost: stock[0]?.unitCost ?? ZERO };
}

/** Makes sure the branch has a stock row for the item (a new branch starts at zero). */
export async function ensureStockRow(tx: Tx, branchId: string, inventoryItemId: string) {
  await tx.branchStock.upsert({
    where: { branchId_inventoryItemId: { branchId, inventoryItemId } },
    update: {},
    create: { branchId, inventoryItemId },
  });
}

// Row lock so concurrent writers serialize on the same item in the same branch.
export async function lockInventoryItem(tx: Tx, id: string, branchId: string) {
  const item = await tx.inventoryItem.findUnique({ where: { id } });
  if (!item) throw new ApiError(404, "Stock item not found");
  await ensureStockRow(tx, branchId, id);
  await tx.$queryRaw`SELECT 1 FROM "BranchStock" WHERE "branchId" = ${branchId} AND "inventoryItemId" = ${id} FOR UPDATE`;
  const stock = await tx.branchStock.findUniqueOrThrow({
    where: { branchId_inventoryItemId: { branchId, inventoryItemId: id } },
    select: { quantity: true, unitCost: true },
  });
  return { ...item, ...stock };
}

/** Changes a branch's stock of one item by `delta` (negative takes away), optionally setting a new average cost. */
export async function changeStock(tx: Tx, branchId: string, inventoryItemId: string, delta: number, unitCost?: number) {
  await tx.branchStock.upsert({
    where: { branchId_inventoryItemId: { branchId, inventoryItemId } },
    update: { quantity: { increment: round4(delta) }, ...(unitCost === undefined ? {} : { unitCost }) },
    create: { branchId, inventoryItemId, quantity: round4(delta), unitCost: unitCost ?? 0 },
  });
}

/** Sets a branch's stock of one item to an exact amount (stock counts). */
export async function setStock(tx: Tx, branchId: string, inventoryItemId: string, quantity: number) {
  await tx.branchStock.upsert({
    where: { branchId_inventoryItemId: { branchId, inventoryItemId } },
    update: { quantity },
    create: { branchId, inventoryItemId, quantity },
  });
}

export async function deductStock(
  tx: Tx,
  branchId: string,
  inventoryItemId: string,
  qty: number,
  allowNegative: boolean,
) {
  const amount = round4(qty);
  if (allowNegative) {
    await changeStock(tx, branchId, inventoryItemId, -amount);
    return;
  }
  const { count } = await tx.branchStock.updateMany({
    where: { branchId, inventoryItemId, quantity: { gte: amount } },
    data: { quantity: { decrement: amount } },
  });
  if (count === 0) {
    const item = await tx.inventoryItem.findUnique({
      where: { id: inventoryItemId },
      select: { name: true, unit: true, stock: { where: { branchId }, select: { quantity: true } } },
    });
    throw new ApiError(
      409,
      item
        ? `Not enough ${item.name} in stock (${Number(item.stock[0]?.quantity ?? 0)} ${item.unit} left)`
        : "Stock item not found",
    );
  }
}

/** Average cost of each item in a branch, for costing recipes and stock movements. */
export async function branchCosts(tx: Tx, branchId: string, inventoryItemIds: string[]) {
  const rows = await tx.branchStock.findMany({
    where: { branchId, inventoryItemId: { in: inventoryItemIds } },
    select: { inventoryItemId: true, unitCost: true },
  });
  return new Map(rows.map((r) => [r.inventoryItemId, Number(r.unitCost)]));
}

export function weightedAverageCost(
  currentQty: number,
  currentCost: number,
  addedQty: number,
  addedCost: number,
) {
  const base = Math.max(currentQty, 0);
  const totalQty = base + addedQty;
  if (totalQty <= 0) return addedCost;
  return round4((base * currentCost + addedQty * addedCost) / totalQty);
}
