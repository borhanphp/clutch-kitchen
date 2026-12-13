import { z } from "zod";
import { prisma, type Tx } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { isYmd, todayYmd, ymdToDateColumn } from "@/lib/dates";
import { deductStock, flattenStock, lockInventoryItem, withStock } from "@/lib/inventory";
import { currentBranchId } from "@/lib/branch";
import { round4 } from "@/lib/stock-math";
import type { AppSettings } from "@/lib/settings";
import { addDays, batchesLeft, daysUntil, expiryStatus } from "@/lib/expiry-math";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

export const expiryDateSchema = z
  .string()
  .refine((v) => isYmd(v), "Enter a valid expiry date")
  .nullable()
  .optional();

/** The expiry date for stock arriving today: the one given, else today plus the item's shelf life. */
export function expiryFor(given: string | null | undefined, shelfLifeDays: number | null, timeZone: string) {
  if (given) return ymdToDateColumn(given);
  if (shelfLifeDays != null) return ymdToDateColumn(addDays(todayYmd(timeZone), shelfLifeDays));
  return null;
}

/**
 * Records a lot of stock that just arrived. The item's row must already be locked and its quantity updated.
 * Older lots the stock no longer reaches are closed as used up, so the open list stays short.
 */
export async function recordBatch(
  tx: Tx,
  args: { branchId: string; inventoryItemId: string; quantity: number; expiresOn: Date | null; purchaseId?: string; note?: string },
) {
  const { branchId } = args;
  await tx.stockBatch.create({
    data: {
      branchId,
      inventoryItemId: args.inventoryItemId,
      quantity: args.quantity,
      expiresOn: args.expiresOn,
      purchaseId: args.purchaseId ?? null,
      note: args.note ?? null,
    },
  });
  const [item, open] = await Promise.all([
    tx.branchStock.findUniqueOrThrow({
      where: { branchId_inventoryItemId: { branchId, inventoryItemId: args.inventoryItemId } },
      select: { quantity: true },
    }),
    tx.stockBatch.findMany({
      where: { branchId, inventoryItemId: args.inventoryItemId, closedAt: null },
      select: { id: true, quantity: true, receivedAt: true },
    }),
  ]);
  const left = batchesLeft(Number(item.quantity), open.map((b) => ({ ...b, quantity: Number(b.quantity) })));
  const usedUp = open.filter((b) => (left.get(b.id) ?? 0) <= 0).map((b) => b.id);
  if (usedUp.length) {
    await tx.stockBatch.updateMany({ where: { id: { in: usedUp } }, data: { closedAt: new Date(), closedReason: "USED_UP" } });
  }
}

export type ExpiryRow = {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  left: number;
  value: number;
  expiresOn: string;
  daysLeft: number;
  status: "expired" | "soon" | "ok";
  receivedAt: string;
  supplier: string | null;
};

/**
 * Open lots with an expiry date that still hold stock, soonest first: in the current branch, or in
 * `branchId` (the dashboard's all-branches view asks each branch the user may see).
 */
export async function getExpiryList(
  settings: AppSettings,
  { withinDays, branchId: forBranch }: { withinDays?: number; branchId?: string } = {},
) {
  const today = todayYmd(settings.timezone);
  const branchId = forBranch ?? (await currentBranchId());
  const found = await prisma.inventoryItem.findMany({
    where: { archived: false, batches: { some: { branchId, closedAt: null, expiresOn: { not: null } } } },
    select: {
      id: true,
      name: true,
      unit: true,
      ...withStock(branchId),
      batches: {
        where: { branchId, closedAt: null },
        select: { id: true, quantity: true, receivedAt: true, expiresOn: true, purchase: { select: { supplier: { select: { name: true } } } } },
      },
    },
  });
  const items = found.map(flattenStock);
  const rows: ExpiryRow[] = [];
  for (const item of items) {
    const left = batchesLeft(Number(item.quantity), item.batches.map((b) => ({ ...b, quantity: Number(b.quantity) })));
    for (const b of item.batches) {
      const qty = left.get(b.id) ?? 0;
      if (!b.expiresOn || qty <= 0) continue;
      const expiresOn = b.expiresOn.toISOString().slice(0, 10);
      const daysLeft = daysUntil(expiresOn, today);
      if (withinDays !== undefined && daysLeft > withinDays) continue;
      rows.push({
        id: b.id,
        itemId: item.id,
        itemName: item.name,
        unit: item.unit,
        left: qty,
        value: Math.round(qty * Number(item.unitCost) * 100) / 100,
        expiresOn,
        daysLeft,
        status: expiryStatus(expiresOn, today, settings.expiryWarnDays),
        receivedAt: b.receivedAt.toISOString(),
        supplier: b.purchase?.supplier?.name ?? null,
      });
    }
  }
  return rows.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || a.itemName.localeCompare(b.itemName));
}

/** Expired and expiring-soon counts, for the dashboard and inventory alerts. */
export async function expirySummary(settings: AppSettings) {
  const rows = await getExpiryList(settings, { withinDays: settings.expiryWarnDays });
  const expired = rows.filter((r) => r.status === "expired");
  return {
    expired: expired.length,
    expiredValue: Math.round(expired.reduce((s, r) => s + r.value, 0) * 100) / 100,
    soon: rows.length - expired.length,
  };
}

export const closeBatchSchema = z.object({
  // waste: throw the rest away and log it as waste. used: it was already used up, nothing to deduct.
  action: z.enum(["waste", "used"]),
});

export async function closeBatch(batchId: string, input: z.infer<typeof closeBatchSchema>, userId: string) {
  return prisma.$transaction(async (tx) => {
    const batch = await tx.stockBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw new ApiError(404, "Batch not found");
    const item = await lockInventoryItem(tx, batch.inventoryItemId, batch.branchId);
    if (batch.closedAt) throw new ApiError(409, "This batch was already dealt with");
    const open = await tx.stockBatch.findMany({
      where: { branchId: batch.branchId, inventoryItemId: item.id, closedAt: null },
      select: { id: true, quantity: true, receivedAt: true },
    });
    const left = round4(batchesLeft(Number(item.quantity), open.map((b) => ({ ...b, quantity: Number(b.quantity) }))).get(batch.id) ?? 0);
    const expires = batch.expiresOn ? batch.expiresOn.toISOString().slice(0, 10) : null;

    if (input.action === "waste" && left > 0) {
      // The lot's stock is on hand by definition, so this never needs to go negative.
      await deductStock(tx, batch.branchId, item.id, left, true);
      await tx.stockMovement.create({
        data: {
          branchId: batch.branchId,
          inventoryItemId: item.id,
          type: "WASTE",
          quantity: -left,
          unitCost: item.unitCost,
          userId,
          note: `Expired${expires ? ` ${expires}` : ""} (received ${batch.receivedAt.toISOString().slice(0, 10)})`,
        },
      });
    }
    await tx.stockBatch.update({
      where: { id: batch.id },
      data: { closedAt: new Date(), closedReason: input.action === "waste" ? "WASTE" : "USED", closedById: userId },
    });
    await audit(
      {
        userId,
        action: input.action === "waste" ? "inventory.expired" : "inventory.batch.used",
        entity: "InventoryItem",
        entityId: item.id,
        summary:
          input.action === "waste"
            ? `Threw away ${left} ${item.unit} of ${item.name}${expires ? ` (expiry ${expires})` : ""}, worth ${(left * Number(item.unitCost)).toFixed(2)}`
            : `Marked ${item.name} batch${expires ? ` (expiry ${expires})` : ""} as already used`,
      },
      tx,
    );
    return { wasted: input.action === "waste" ? left : 0 };
  }, TX_OPTIONS);
}
