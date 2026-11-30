import { z } from "zod";
import { DiscountType, OrderType, PaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { computeTotals, settlePayments } from "@/lib/pricing";
import { deductStock, round4 } from "@/lib/inventory";
import type { AppSettings } from "@/lib/settings";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

export const createOrderSchema = z.object({
  orderType: z.nativeEnum(OrderType).default(OrderType.DINE_IN),
  tableNumber: z.string().trim().max(20).optional(),
  note: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        quantity: z.number().int().positive().max(999),
        note: z.string().trim().max(200).optional(),
      }),
    )
    .min(1, "Add at least one item"),
  discount: z
    .object({ type: z.nativeEnum(DiscountType), value: z.number().nonnegative() })
    .nullable()
    .optional(),
  tip: z.number().nonnegative().max(100000).default(0),
  payments: z
    .array(
      z.object({
        method: z.nativeEnum(PaymentMethod),
        amount: z.number().positive(),
        tendered: z.number().nonnegative().optional(),
      }),
    )
    .min(1, "Add a payment"),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export async function createOrder(input: CreateOrderInput, userId: string, settings: AppSettings) {
  if (input.discount?.type === "PERCENT" && input.discount.value > 100) {
    throw new ApiError(400, "Discount cannot exceed 100%");
  }

  return prisma.$transaction(async (tx) => {
    const ids = [...new Set(input.items.map((i) => i.menuItemId))];
    const menuItems = await tx.menuItem.findMany({
      where: { id: { in: ids }, active: true, archived: false },
      include: { recipes: { include: { inventoryItem: true } } },
    });
    if (menuItems.length !== ids.length) {
      throw new ApiError(409, "One or more items are no longer available. Refresh the menu.");
    }
    const byId = new Map(menuItems.map((m) => [m.id, m]));
    // In MANUAL mode recipes still price COGS, but stock only moves through manual usage entries.
    const deductOnSale = settings.stockDeductionMode !== "MANUAL";

    const deductions = new Map<string, number>();
    const lines = input.items.map((line) => {
      const menuItem = byId.get(line.menuItemId)!;
      const unitPrice = Number(menuItem.price);
      let unitCogs = Number(menuItem.cost ?? 0);
      if (menuItem.recipes.length > 0) {
        unitCogs = 0;
        for (const r of menuItem.recipes) {
          if (deductOnSale) {
            const used = Number(r.quantityUsed) * line.quantity;
            deductions.set(r.inventoryItemId, (deductions.get(r.inventoryItemId) ?? 0) + used);
          }
          unitCogs += Number(r.quantityUsed) * Number(r.inventoryItem.unitCost);
        }
      }
      return {
        menuItemId: menuItem.id,
        name: menuItem.name,
        unitPrice,
        quantity: line.quantity,
        lineTotal: Math.round(unitPrice * line.quantity * 100) / 100,
        cogs: Math.round(unitCogs * line.quantity * 100) / 100,
        note: line.note || null,
      };
    });

    const totals = computeTotals({
      lines,
      discount: input.discount ?? null,
      taxRate: settings.taxRate,
      tip: input.tip,
    });
    const settlement = settlePayments(totals.total, input.payments);
    if (!settlement.balanced) {
      throw new ApiError(
        400,
        settlement.remaining > 0
          ? `Payments are short by ${settlement.remaining.toFixed(2)}`
          : `Payments exceed the total by ${(-settlement.remaining).toFixed(2)}`,
      );
    }
    if (settlement.tenderShort) {
      throw new ApiError(400, "Cash tendered is less than the cash amount due");
    }

    // Deduct stock before taking the order-number lock so failing sales never queue on it.
    for (const [inventoryItemId, qty] of deductions) {
      await deductStock(tx, inventoryItemId, qty, settings.allowNegativeStock);
    }

    const counter = await tx.counter.upsert({
      where: { id: "orderNumber" },
      update: { value: { increment: 1 } },
      create: { id: "orderNumber", value: 1001 },
    });

    const order = await tx.order.create({
      data: {
        orderNumber: counter.value,
        orderType: input.orderType,
        tableNumber: input.orderType === "DINE_IN" ? input.tableNumber || null : null,
        note: input.note || null,
        subtotal: totals.subtotal,
        discountType: totals.discount > 0 ? input.discount!.type : null,
        discountValue: totals.discount > 0 ? input.discount!.value : null,
        discount: totals.discount,
        tax: totals.tax,
        tip: totals.tip,
        total: totals.total,
        amountTendered: settlement.amountTendered,
        changeDue: settlement.changeDue,
        createdById: userId,
        items: { create: lines },
        payments: {
          create: input.payments.map((p) => ({ method: p.method, amount: p.amount })),
        },
      },
      include: { items: true, payments: true },
    });

    if (deductions.size > 0) {
      const costs = new Map(
        menuItems.flatMap((m) =>
          m.recipes.map((r) => [r.inventoryItemId, Number(r.inventoryItem.unitCost)] as const),
        ),
      );
      await tx.stockMovement.createMany({
        data: [...deductions].map(([inventoryItemId, qty]) => ({
          inventoryItemId,
          type: "SALE" as const,
          quantity: -round4(qty),
          unitCost: costs.get(inventoryItemId) ?? 0,
          orderId: order.id,
          userId,
          note: `Order #${order.orderNumber}`,
        })),
      });
    }

    return order;
  }, TX_OPTIONS);
}

export const voidOrderSchema = z.object({
  reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(300),
  restock: z.boolean().default(true),
});

export async function voidOrder(
  orderId: string,
  input: z.infer<typeof voidOrderSchema>,
  userId: string,
) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: "COMPLETED" },
      data: {
        status: "VOIDED",
        voidedAt: new Date(),
        voidedById: userId,
        voidReason: input.reason,
        kitchenStatus: "SERVED",
      },
    });
    if (count === 0) {
      const exists = await tx.order.findUnique({ where: { id: orderId }, select: { id: true } });
      throw new ApiError(exists ? 409 : 404, exists ? "Order is already voided" : "Order not found");
    }

    let order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    let restocked = false;

    if (input.restock) {
      const sales = await tx.stockMovement.findMany({ where: { orderId, type: "SALE" } });
      for (const m of sales) {
        const qty = -Number(m.quantity);
        await tx.inventoryItem.update({
          where: { id: m.inventoryItemId },
          data: { quantity: { increment: qty } },
        });
      }
      // Nothing was deducted for this sale (manual counting, or no recipes), so nothing comes back.
      if (sales.length) {
        restocked = true;
        order = await tx.order.update({ where: { id: orderId }, data: { restocked } });
        await tx.stockMovement.createMany({
          data: sales.map((m) => ({
            inventoryItemId: m.inventoryItemId,
            type: "VOID_RETURN" as const,
            quantity: -Number(m.quantity),
            unitCost: m.unitCost,
            orderId,
            userId,
            note: `Void #${order.orderNumber}`,
          })),
        });
      }
    }

    await audit(
      {
        userId,
        action: "order.void",
        entity: "Order",
        entityId: orderId,
        summary: `Voided order #${order.orderNumber} (${Number(order.total).toFixed(2)}): ${input.reason}${restocked ? " · restocked" : ""}`,
      },
      tx,
    );
    return order;
  }, TX_OPTIONS);
}
