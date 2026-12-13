import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { lockRow, prisma, type Tx } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { round2 } from "@/lib/pricing";
import { round4 } from "@/lib/stock-math";
import { isYmd, ymdToDateColumn } from "@/lib/dates";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { countOf } from "@/lib/format";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

const lineSchema = z.object({
  inventoryItemId: z.string().min(1),
  quantity: z.number().positive("Quantities must be above zero").max(1_000_000),
  unitCost: z.number().nonnegative().max(10_000_000),
});

const orderFields = {
  supplierId: z.string().min(1).nullable(),
  note: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  expectedAt: z
    .string()
    .refine((v) => v === "" || isYmd(v), "Pick a valid date")
    .transform((v) => v || null)
    .nullable()
    .optional(),
  lines: z.array(lineSchema).min(1, "Add at least one item").max(100),
};

export const createOrdersSchema = z.object({
  orders: z.array(z.object(orderFields)).min(1).max(30),
});
export const updateOrderSchema = z.object(orderFields);
export const orderActionSchema = z.object({ action: z.enum(["send", "cancel", "reopen"]) });

type OrderInput = z.infer<typeof updateOrderSchema>;

async function checkLines(tx: Tx, lines: OrderInput["lines"]) {
  const ids = lines.map((l) => l.inventoryItemId);
  if (new Set(ids).size !== ids.length) throw new ApiError(400, "Each stock item can only appear once per order");
  const items = await tx.inventoryItem.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, archived: true, isPrep: true } });
  if (items.length !== ids.length) throw new ApiError(409, "A stock item on this order no longer exists. Refresh the page.");
  const bad = items.find((i) => i.archived || i.isPrep);
  if (bad) throw new ApiError(409, `${bad.name} cannot be ordered${bad.isPrep ? " (it is made in-house)" : " (it is archived)"}`);
}

async function checkSupplier(tx: Tx, supplierId: string | null) {
  if (!supplierId) return null;
  const supplier = await tx.supplier.findUnique({ where: { id: supplierId }, select: { name: true, active: true } });
  if (!supplier || !supplier.active) throw new ApiError(409, "That supplier no longer exists. Refresh the page.");
  return supplier.name;
}

const linesData = (lines: OrderInput["lines"]) =>
  lines.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: round4(l.quantity), unitCost: round4(l.unitCost) }));

const orderTotal = (lines: OrderInput["lines"]) => round2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));

/** Creates one draft order per supplier in one go (the reorder screen splits low stock by supplier). */
export async function createPurchaseOrders(orders: OrderInput[], userId: string) {
  const branchId = await currentBranchId();
  return prisma.$transaction(async (tx) => {
    const created = [];
    for (const o of orders) {
      await checkLines(tx, o.lines);
      const supplierName = await checkSupplier(tx, o.supplierId);
      // Purchase-order numbers run per branch, like order numbers.
      const counterId = `${branchId}:purchaseOrderNumber`;
      const counter = await tx.counter.upsert({
        where: { id: counterId },
        update: { value: { increment: 1 } },
        create: { id: counterId, value: 1 },
      });
      const po = await tx.purchaseOrder.create({
        data: {
          branchId,
          number: counter.value,
          supplierId: o.supplierId,
          note: o.note ?? null,
          expectedAt: o.expectedAt ? ymdToDateColumn(o.expectedAt) : null,
          createdById: userId,
          lines: { create: linesData(o.lines) },
        },
      });
      await audit(
        {
          userId,
          action: "purchaseOrder.create",
          entity: "PurchaseOrder",
          entityId: po.id,
          summary: `Drafted purchase order #${po.number}${supplierName ? ` for ${supplierName}` : ""}: ${countOf(o.lines.length, "item", "items")}, about ${orderTotal(o.lines).toFixed(2)}`,
        },
        tx,
      );
      created.push(po);
    }
    return created;
  }, TX_OPTIONS);
}

async function lockOrder(tx: Tx, id: string) {
  if (!(await lockRow(tx, "PurchaseOrder", id))) throw new ApiError(404, "Purchase order not found");
  return tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
}

export async function updatePurchaseOrder(id: string, input: OrderInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const po = await lockOrder(tx, id);
    if (po.status !== "DRAFT" && po.status !== "SENT") throw new ApiError(409, "Only open orders can be changed");
    await checkLines(tx, input.lines);
    await checkSupplier(tx, input.supplierId);
    await tx.purchaseOrderLine.deleteMany({ where: { purchaseOrderId: id } });
    const updated = await tx.purchaseOrder.update({
      where: { id },
      data: {
        supplierId: input.supplierId,
        note: input.note ?? null,
        expectedAt: input.expectedAt ? ymdToDateColumn(input.expectedAt) : null,
        lines: { create: linesData(input.lines) },
      },
    });
    await audit(
      {
        userId,
        action: "purchaseOrder.update",
        entity: "PurchaseOrder",
        entityId: id,
        summary: `Updated purchase order #${po.number}: ${countOf(input.lines.length, "item", "items")}, about ${orderTotal(input.lines).toFixed(2)}`,
      },
      tx,
    );
    return updated;
  }, TX_OPTIONS);
}

export async function changeOrderStatus(id: string, action: z.infer<typeof orderActionSchema>["action"], userId: string) {
  return prisma.$transaction(async (tx) => {
    const po = await lockOrder(tx, id);
    const open = po.status === "DRAFT" || po.status === "SENT";
    let data: Prisma.PurchaseOrderUpdateInput;
    let summary: string;
    if (action === "send") {
      if (!open) throw new ApiError(409, "Only open orders can be sent");
      data = { status: "SENT", sentAt: new Date() };
      summary = `Marked purchase order #${po.number} as sent`;
    } else if (action === "cancel") {
      if (!open) throw new ApiError(409, "Only open orders can be cancelled");
      data = { status: "CANCELLED", cancelledAt: new Date() };
      summary = `Cancelled purchase order #${po.number}`;
    } else {
      if (po.status !== "CANCELLED") throw new ApiError(409, "Only cancelled orders can be reopened");
      data = { status: "DRAFT", cancelledAt: null, sentAt: null };
      summary = `Reopened purchase order #${po.number}`;
    }
    const updated = await tx.purchaseOrder.update({ where: { id }, data });
    await audit({ userId, action: `purchaseOrder.${action}`, entity: "PurchaseOrder", entityId: id, summary }, tx);
    return updated;
  }, TX_OPTIONS);
}

/** Called inside the delivery transaction: the order must still be open, and is closed by it. */
export async function fulfilOrder(tx: Tx, id: string, purchaseId: string, branchId: string) {
  const po = await lockOrder(tx, id);
  if (po.branchId !== branchId) throw new ApiError(409, `Purchase order #${po.number} is for another branch`);
  if (po.status !== "DRAFT" && po.status !== "SENT") {
    throw new ApiError(409, `Purchase order #${po.number} is already ${po.status === "RECEIVED" ? "received" : "cancelled"}`);
  }
  await tx.purchaseOrder.update({ where: { id }, data: { status: "RECEIVED", receivedAt: new Date(), purchaseId } });
  return po;
}

export type ReorderRow = {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  reorderLevel: number;
  target: number;
  onOrder: number;
  suggested: number;
  unitCost: number;
  supplierId: string | null;
};

/** Stock at or below its reorder level in the current branch, with how much to order to get back up to the par level. */
export async function reorderSuggestions(): Promise<ReorderRow[]> {
  const branchId = await currentBranchId();
  const [rows, onOrder] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: { archived: false, isPrep: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: true, reorderLevel: true, parLevel: true, supplierId: true, ...withStock(branchId) },
    }),
    prisma.purchaseOrderLine.groupBy({
      by: ["inventoryItemId"],
      where: { purchaseOrder: { branchId, status: { in: ["DRAFT", "SENT"] } } },
      _sum: { quantity: true },
    }),
  ]);
  const items = rows.map(flattenStock);
  const ordered = new Map(onOrder.map((o) => [o.inventoryItemId, Number(o._sum.quantity ?? 0)]));
  return items
    .filter((i) => Number(i.quantity) <= Number(i.reorderLevel) && Number(i.reorderLevel) > 0)
    .map((i) => {
      const quantity = Number(i.quantity);
      const reorderLevel = Number(i.reorderLevel);
      const target = i.parLevel != null && Number(i.parLevel) > reorderLevel ? Number(i.parLevel) : reorderLevel * 2;
      const pending = ordered.get(i.id) ?? 0;
      return {
        id: i.id,
        name: i.name,
        unit: i.unit,
        quantity,
        reorderLevel,
        target,
        onOrder: round4(pending),
        // Negative stock still only needs bringing up to the target.
        suggested: Math.max(round4(target - Math.max(quantity, 0) - pending), 0),
        unitCost: Number(i.unitCost),
        supplierId: i.supplierId,
      };
    });
}
