import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api";

type Tx = Prisma.TransactionClient;

export const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

// Row lock so concurrent writers serialize on the same stock item.
export async function lockInventoryItem(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "InventoryItem" WHERE id = ${id} FOR UPDATE`;
  const item = await tx.inventoryItem.findUnique({ where: { id } });
  if (!item) throw new ApiError(404, "Stock item not found");
  return item;
}

export async function deductStock(
  tx: Tx,
  inventoryItemId: string,
  qty: number,
  allowNegative: boolean,
) {
  const amount = round4(qty);
  if (allowNegative) {
    await tx.inventoryItem.update({
      where: { id: inventoryItemId },
      data: { quantity: { decrement: amount } },
    });
    return;
  }
  const { count } = await tx.inventoryItem.updateMany({
    where: { id: inventoryItemId, quantity: { gte: amount } },
    data: { quantity: { decrement: amount } },
  });
  if (count === 0) {
    const item = await tx.inventoryItem.findUnique({
      where: { id: inventoryItemId },
      select: { name: true, quantity: true, unit: true },
    });
    throw new ApiError(
      409,
      item
        ? `Not enough ${item.name} in stock (${Number(item.quantity)} ${item.unit} left)`
        : "Stock item not found",
    );
  }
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
