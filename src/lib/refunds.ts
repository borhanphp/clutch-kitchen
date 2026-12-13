import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { lockRow, prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { round2 } from "@/lib/pricing";
import { round4 } from "@/lib/stock-math";
import { changeStock } from "@/lib/inventory";
import type { AppSettings } from "@/lib/settings";
import { shiftForPayment } from "@/lib/shifts";
import { refundLoyalty } from "@/lib/loyalty";
import { leftByMethod, lineRefund, refundable, shareOut, splitRefund, type RefundOrder } from "@/lib/refund-math";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

export const refundSchema = z.object({
  // Items handed back; empty for a money-only refund (overcharge, goodwill).
  lines: z
    .array(z.object({ orderItemId: z.string().min(1), quantity: z.number().int().positive().max(999) }))
    .max(100)
    .default([]),
  amount: z.number().positive("Enter the amount to refund").max(1_000_000),
  method: z.enum(["CASH", "CARD", "MOBILE", "OTHER"]),
  reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(300),
  // Put the refunded items' ingredients back on the shelf (food not made, or returned unopened).
  restock: z.boolean().default(false),
});

export type RefundInput = z.infer<typeof refundSchema>;

export const refundOrderNumbers = (o: { subtotal: Prisma.Decimal; discount: Prisma.Decimal; tax: Prisma.Decimal; tip: Prisma.Decimal; total: Prisma.Decimal; refunded: Prisma.Decimal }): RefundOrder => ({
  subtotal: Number(o.subtotal),
  discount: Number(o.discount),
  tax: Number(o.tax),
  tip: Number(o.tip),
  total: Number(o.total),
  refunded: Number(o.refunded),
});

/** Pays money back on a paid order, for some of its items or as a plain amount. */
export async function refundOrder(orderId: string, input: RefundInput, userId: string, settings: AppSettings) {
  return prisma.$transaction(async (tx) => {
    // Lock order: order → shift → customer → stock, as in a sale.
    await lockRow(tx, "Order", orderId);
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: { where: { voidedAt: null } } },
    });
    if (!order) throw new ApiError(404, "Order not found");
    if (order.status !== "COMPLETED") {
      throw new ApiError(409, order.status === "OPEN" ? "This tab is not paid yet. Cancel items instead." : "This order was voided");
    }
    const nums = refundOrderNumbers(order);
    const left = refundable(nums);
    if (left <= 0) throw new ApiError(409, "This order has already been refunded in full");
    const amount = round2(input.amount);
    if (amount > left + 0.004) throw new ApiError(400, `You can refund at most ${left.toFixed(2)} on this order`);
    // Money goes back the way it came in: no more cash than was paid in cash (less earlier cash refunds).
    const [payments, earlier] = await Promise.all([
      tx.payment.findMany({ where: { orderId }, select: { method: true, amount: true } }),
      tx.refund.findMany({ where: { orderId }, select: { method: true, amount: true } }),
    ]);
    const byMethod = leftByMethod(
      payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
      earlier.map((r) => ({ method: r.method, amount: Number(r.amount) })),
    );
    if (amount > (byMethod[input.method] ?? 0) + 0.004) {
      throw new ApiError(400, "That is more than the guest paid this way. Choose how they paid, or refund less.");
    }

    // The items handed back, checked against what is left of each line.
    const ids = input.lines.map((l) => l.orderItemId);
    if (new Set(ids).size !== ids.length) throw new ApiError(400, "Each item can only be listed once");
    const picked = input.lines.map((l) => {
      const item = order.items.find((i) => i.id === l.orderItemId);
      if (!item) throw new ApiError(409, "An item is no longer on this order. Refresh the page.");
      const remaining = item.quantity - item.refundedQuantity;
      if (l.quantity > remaining) {
        throw new ApiError(409, remaining ? `Only ${remaining} × ${item.name} left to refund` : `${item.name} was already refunded`);
      }
      return { item, quantity: l.quantity };
    });

    const shiftId = input.method === "CASH" ? await shiftForPayment(tx, userId, settings.requireShift, order.branchId) : null;
    const refundedTotal = round2(nums.refunded + amount);
    const pointsBack = await refundLoyalty(tx, {
      orderId,
      orderNumber: order.orderNumber,
      refundedTotal,
      orderTotal: nums.total,
      userId,
    });

    // Sales and tax parts of the money, spread over the items in proportion to what they cost the guest.
    const split = splitRefund(nums, amount);
    const lineNets = shareOut(
      split.net,
      picked.map((p) => lineRefund(nums, Number(p.item.unitPrice), p.quantity).net),
    );

    // Restocking returns each refunded unit's share of what the line took from stock.
    let restocked = false;
    const lineCogs = picked.map(() => 0);
    if (input.restock && picked.length) {
      const sales = await tx.stockMovement.findMany({
        where: { orderItemId: { in: picked.map((p) => p.item.id) }, type: "SALE" },
      });
      const back = new Map<string, { qty: number; unitCost: Prisma.Decimal; orderItemId: string }[]>();
      for (const [i, p] of picked.entries()) {
        const share = p.quantity / p.item.quantity;
        for (const m of sales.filter((s) => s.orderItemId === p.item.id)) {
          const qty = round4(-Number(m.quantity) * share);
          if (qty > 0) back.set(m.inventoryItemId, [...(back.get(m.inventoryItemId) ?? []), { qty, unitCost: m.unitCost, orderItemId: p.item.id }]);
        }
        lineCogs[i] = round2(Number(p.item.cogs) * share);
      }
      for (const inventoryItemId of [...back.keys()].sort()) {
        const total = round4(back.get(inventoryItemId)!.reduce((s, r) => s + r.qty, 0));
        await changeStock(tx, order.branchId, inventoryItemId, total);
      }
      const rows = [...back].flatMap(([inventoryItemId, parts]) =>
        parts.map((r) => ({
          branchId: order.branchId,
          inventoryItemId,
          type: "VOID_RETURN" as const,
          quantity: r.qty,
          unitCost: r.unitCost,
          orderId,
          orderItemId: r.orderItemId,
          userId,
          note: `Refund #${order.orderNumber}`,
        })),
      );
      if (rows.length) {
        restocked = true;
        await tx.stockMovement.createMany({ data: rows });
      }
    }

    const refund = await tx.refund.create({
      data: {
        branchId: order.branchId,
        orderId,
        amount,
        netAmount: split.net,
        taxAmount: split.tax,
        method: input.method,
        reason: input.reason,
        restocked,
        shiftId,
        createdById: userId,
        lines: {
          create: picked.map((p, i) => ({
            orderItemId: p.item.id,
            quantity: p.quantity,
            amount: lineNets[i],
            cogs: restocked ? lineCogs[i] : 0,
          })),
        },
      },
    });
    for (const p of picked) {
      await tx.orderItem.update({ where: { id: p.item.id }, data: { refundedQuantity: { increment: p.quantity } } });
    }
    await tx.order.update({ where: { id: orderId }, data: { refunded: refundedTotal } });

    const what = picked.length ? picked.map((p) => `${p.quantity} × ${p.item.name}`).join(", ") : "amount only";
    await audit(
      {
        userId,
        action: "order.refund",
        entity: "Order",
        entityId: orderId,
        summary: `Refunded ${amount.toFixed(2)} (${input.method.toLowerCase()}) on order #${order.orderNumber}: ${what}. ${input.reason}${restocked ? " · restocked" : ""}${pointsBack ? ` · ${pointsBack} points taken back` : ""}`,
      },
      tx,
    );
    return { ...refund, pointsBack, refunded: refundedTotal };
  }, TX_OPTIONS);
}
