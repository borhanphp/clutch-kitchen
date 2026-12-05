import { z } from "zod";
import { DiscountType, KitchenStatus, OrderType, PaymentMethod, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { computeTotals, round2, settlePayments, type DiscountInput } from "@/lib/pricing";
import { deductStock } from "@/lib/inventory";
import { addNeeds, needsCost, roundNeeds, unitNeeds, type ModifierDef } from "@/lib/stock-math";
import type { AppSettings } from "@/lib/settings";
import { shiftForPayment } from "@/lib/shifts";
import { requireCustomer } from "@/lib/customers";
import { loyaltyRules, prepareRedeem, reverseLoyalty, settleLoyalty } from "@/lib/loyalty";
import { comboRecipe, picksExtra, resolvePicks, type ComboPick, type ComboSlotDef } from "@/lib/combo-math";
import { priceNow } from "@/lib/price-rules";
import { runningSpecials } from "@/lib/specials";

type Tx = Prisma.TransactionClient;

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

const lineSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int().positive().max(999),
  note: z.string().trim().max(200).optional(),
  modifierIds: z.array(z.string().min(1)).max(30).default([]),
  // Set meals: the dish picked for each part (parts left out get their first available dish).
  choices: z.array(z.object({ slotId: z.string().min(1), menuItemId: z.string().min(1) })).max(10).default([]),
  // The unit price the till showed; a special starting or ending in between is caught instead of charged silently.
  unitPrice: z.number().nonnegative().optional(),
});
const discountSchema = z
  .object({ type: z.nativeEnum(DiscountType), value: z.number().nonnegative() })
  .nullable()
  .optional();
const paymentsSchema = z.array(
  z.object({
    // Points are spent through redeemPoints, never sent as a payment line.
    method: z.nativeEnum(PaymentMethod).refine((m) => m !== "LOYALTY", "Use redeemPoints to pay with points"),
    amount: z.number().positive(),
    tendered: z.number().nonnegative().optional(),
  }),
);

export const createOrderSchema = z.object({
  orderType: z.nativeEnum(OrderType).default(OrderType.DINE_IN),
  tableNumber: z.string().trim().max(20).optional(),
  tableId: z.string().min(1).optional(),
  note: z.string().trim().max(500).optional(),
  items: z.array(lineSchema).min(1, "Add at least one item"),
  discount: discountSchema,
  tip: z.number().nonnegative().max(100000).default(0),
  payments: paymentsSchema.default([]),
  // Open a tab: send to the kitchen now, take payment later.
  open: z.boolean().default(false),
  customerId: z.string().min(1).optional(),
  // Loyalty points the guest spends on this bill.
  redeemPoints: z.number().int().positive().max(10_000_000).optional(),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const addItemsSchema = z.object({
  items: z.array(lineSchema).min(1, "Add at least one item"),
  // Attach a guest to a tab that was opened without one.
  customerId: z.string().min(1).optional(),
});

export const payOrderSchema = z.object({
  // Anything still on the ticket that has not gone to the kitchen yet.
  items: z.array(lineSchema).default([]),
  discount: discountSchema,
  tip: z.number().nonnegative().max(100000).default(0),
  payments: paymentsSchema.default([]),
  customerId: z.string().min(1).optional(),
  redeemPoints: z.number().int().positive().max(10_000_000).optional(),
});

export const voidItemSchema = z.object({
  reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(300),
  restock: z.boolean().default(true),
});

export const voidOrderSchema = z.object({
  reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(300),
  restock: z.boolean().default(true),
});

type LineInput = z.infer<typeof lineSchema>;

type PricedLine = {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  cogs: number;
  note: string | null;
  // Sold at a special price (happy hour): its name and the regular price.
  specialName: string | null;
  regularPrice: number | null;
  modifiers: { modifierId: string; name: string; kind: "ADD" | "REMOVE"; price: Prisma.Decimal }[];
  // Set meals: what went into each one.
  components: { menuItemId: string; slotName: string; name: string; quantity: number; extraPrice: number; sortOrder: number }[];
  // Stock this line takes, by stock item (empty when sales do not deduct stock).
  needs: Map<string, number>;
};

/** Prices each line and works out the stock it takes: recipe, options and trimming loss. */
async function priceLines(tx: Tx, items: LineInput[], settings: AppSettings) {
  const ids = [...new Set(items.map((i) => i.menuItemId))];
  const menuItems = await tx.menuItem.findMany({
    where: { id: { in: ids }, active: true, archived: false },
    include: {
      recipes: { include: { inventoryItem: true } },
      modifiers: { include: { ingredients: { include: { inventoryItem: true } } } },
      comboSlots: {
        orderBy: { sortOrder: "asc" },
        include: {
          options: {
            orderBy: { sortOrder: "asc" },
            include: { menuItem: { include: { recipes: { include: { inventoryItem: true } } } } },
          },
        },
      },
    },
  });
  if (menuItems.length !== ids.length) {
    throw new ApiError(409, "One or more items are no longer available. Refresh the menu.");
  }
  const byId = new Map(menuItems.map((m) => [m.id, m]));
  const stock = new Map(
    menuItems
      .flatMap((m) => [
        ...m.recipes.map((r) => r.inventoryItem),
        ...m.modifiers.flatMap((x) => x.ingredients.map((i) => i.inventoryItem)),
        ...m.comboSlots.flatMap((s) => s.options.flatMap((o) => o.menuItem.recipes.map((r) => r.inventoryItem))),
      ])
      .map((s) => [s.id, s]),
  );
  const lossOf = (id: string) => Number(stock.get(id)?.trimLossPercent ?? 0);
  const costOf = (id: string) => Number(stock.get(id)?.unitCost ?? 0);
  // In MANUAL mode recipes still price COGS, but stock only moves through manual usage entries.
  const deductOnSale = settings.stockDeductionMode !== "MANUAL";
  const specials = await runningSpecials(tx, settings.timezone);

  const lines: PricedLine[] = items.map((line) => {
    const menuItem = byId.get(line.menuItemId)!;
    const chosen = [...new Set(line.modifierIds)].map((id) => {
      const m = menuItem.modifiers.find((x) => x.id === id);
      if (!m) throw new ApiError(409, `An option on ${menuItem.name} is no longer available. Refresh the menu.`);
      return m;
    });
    const defs: ModifierDef[] = chosen.map((m) => ({
      id: m.id,
      kind: m.kind,
      price: Number(m.price),
      ingredients: m.ingredients.map((i) => ({ inventoryItemId: i.inventoryItemId, quantity: Number(i.quantity) })),
    }));
    const picks = pickDishes(menuItem, line.choices);
    const dishes = new Map(menuItem.comboSlots.flatMap((s) => s.options.map((o) => [o.menuItemId, o.menuItem] as const)));
    const recipe = comboRecipe(
      menuItem.recipes.map((r) => ({ inventoryItemId: r.inventoryItemId, quantityUsed: Number(r.quantityUsed) })),
      picks,
      (id) => (dishes.get(id)?.recipes ?? []).map((r) => ({ inventoryItemId: r.inventoryItemId, quantityUsed: Number(r.quantityUsed) })),
    );
    const unit = unitNeeds(recipe, defs, lossOf);
    // Specials change the dish's own price; options and set meal upgrades keep theirs.
    const base = priceNow({ id: menuItem.id, categoryId: menuItem.categoryId, price: Number(menuItem.price) }, specials);
    const unitPrice = round2(base.price + defs.reduce((s, d) => s + d.price, 0) + picksExtra(picks));
    if (line.unitPrice !== undefined && Math.abs(line.unitPrice - unitPrice) > 0.005) {
      throw new ApiError(
        409,
        `The price of ${menuItem.name} has changed (a special started or ended). Check the ticket and try again.`,
      );
    }
    // Without a recipe the fallback cost stands in for the dish (in a set meal, for each dish in it);
    // add-on ingredients are costed on top.
    const fallback = picks.length
      ? picks.reduce((s, p) => {
          const dish = dishes.get(p.option.menuItemId);
          return s + (dish && !dish.recipes.length ? Number(dish.cost ?? 0) * p.slot.quantity : 0);
        }, 0)
      : menuItem.recipes.length
        ? 0
        : Number(menuItem.cost ?? 0);
    const unitCogs = fallback + needsCost(unit, costOf);
    return {
      menuItemId: menuItem.id,
      name: menuItem.name,
      unitPrice,
      quantity: line.quantity,
      lineTotal: round2(unitPrice * line.quantity),
      cogs: round2(unitCogs * line.quantity),
      note: line.note || null,
      specialName: base.special?.name ?? null,
      regularPrice: base.special ? Number(menuItem.price) : null,
      modifiers: chosen.map((m) => ({ modifierId: m.id, name: m.name, kind: m.kind, price: m.price })),
      components: picks.map((p, i) => ({
        menuItemId: p.option.menuItemId,
        slotName: p.slot.name,
        name: p.option.name,
        quantity: p.slot.quantity,
        extraPrice: p.option.extraPrice,
        sortOrder: i,
      })),
      needs: deductOnSale ? roundNeeds(addNeeds(new Map(), unit, line.quantity)) : new Map(),
    };
  });
  return { lines, costOf };
}

type ComboSource = {
  name: string;
  comboSlots: {
    id: string;
    name: string;
    quantity: number;
    options: { menuItemId: string; extraPrice: Prisma.Decimal; menuItem: { name: string; active: boolean; archived: boolean } }[];
  }[];
};

/** The dish in each part of a set meal, checking each is still on sale. Empty for an ordinary dish. */
function pickDishes(item: ComboSource, choices: { slotId: string; menuItemId: string }[]): ComboPick[] {
  if (!item.comboSlots.length) {
    if (choices.length) throw new ApiError(409, `${item.name} is no longer a set meal. Refresh the menu.`);
    return [];
  }
  const slots: ComboSlotDef[] = item.comboSlots.map((s) => ({
    id: s.id,
    name: s.name,
    quantity: s.quantity,
    options: s.options.map((o) => ({
      menuItemId: o.menuItemId,
      name: o.menuItem.name,
      extraPrice: Number(o.extraPrice),
      available: o.menuItem.active && !o.menuItem.archived,
    })),
  }));
  if (choices.some((c) => !slots.some((s) => s.id === c.slotId))) {
    throw new ApiError(409, `${item.name} has changed. Refresh the menu.`);
  }
  return resolvePicks(slots, choices).map((p, i) => {
    if (p) return p;
    const slot = slots[i];
    const chosen = choices.find((c) => c.slotId === slot.id);
    const dish = chosen && slot.options.find((o) => o.menuItemId === chosen.menuItemId);
    if (chosen && !dish) throw new ApiError(409, `${item.name} has changed. Refresh the menu.`);
    throw new ApiError(
      409,
      dish
        ? `${dish.name} is not available, so it cannot go in ${item.name}. Pick another.`
        : `${item.name} cannot be made right now: nothing is available for ${slot.name}`,
    );
  });
}

/** Takes the lines' stock out, locking rows in one stable order so concurrent sales cannot deadlock. */
async function deductLines(tx: Tx, lines: PricedLine[], settings: AppSettings) {
  const total = new Map<string, number>();
  for (const l of lines) addNeeds(total, l.needs);
  const ordered = [...roundNeeds(total)].filter(([, q]) => q > 0).sort(([a], [b]) => a.localeCompare(b));
  for (const [inventoryItemId, qty] of ordered) {
    await deductStock(tx, inventoryItemId, qty, settings.allowNegativeStock);
  }
}

/** Writes one kitchen round of lines, with a SALE movement per line and ingredient. */
async function writeRound(
  tx: Tx,
  order: { id: string; orderNumber: number },
  round: number,
  lines: PricedLine[],
  costOf: (id: string) => number,
  userId: string,
) {
  const movements: Prisma.StockMovementCreateManyInput[] = [];
  for (const { needs, modifiers, components, ...line } of lines) {
    const item = await tx.orderItem.create({
      data: {
        ...line,
        orderId: order.id,
        round,
        modifiers: modifiers.length ? { create: modifiers } : undefined,
        components: components.length ? { create: components } : undefined,
      },
    });
    for (const [inventoryItemId, qty] of needs) {
      if (!(qty > 0)) continue;
      movements.push({
        inventoryItemId,
        type: "SALE",
        quantity: -qty,
        unitCost: costOf(inventoryItemId),
        orderId: order.id,
        orderItemId: item.id,
        userId,
        note: `Order #${order.orderNumber}`,
      });
    }
  }
  if (movements.length) await tx.stockMovement.createMany({ data: movements });
}

async function lockOrder(tx: Tx, orderId: string) {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  const order = await tx.order.findUnique({ where: { id: orderId } });
  if (!order) throw new ApiError(404, "Order not found");
  return order;
}

async function requireOpen(tx: Tx, orderId: string) {
  const order = await lockOrder(tx, orderId);
  if (order.status !== "OPEN") {
    throw new ApiError(409, order.status === "VOIDED" ? "This tab was voided" : "This tab is already paid");
  }
  return order;
}

/** Totals from the lines still on the order (cancelled lines do not count). */
async function liveTotals(tx: Tx, orderId: string, taxRate: number, discount: DiscountInput = null, tip = 0) {
  const items = await tx.orderItem.findMany({
    where: { orderId, voidedAt: null },
    select: { unitPrice: true, quantity: true },
  });
  const totals = computeTotals({
    lines: items.map((i) => ({ unitPrice: Number(i.unitPrice), quantity: i.quantity })),
    discount,
    taxRate,
    tip,
  });
  return { totals, count: items.length };
}

const KITCHEN_ORDER: KitchenStatus[] = ["NEW", "PREPARING", "READY", "SERVED"];

/** The order-level kitchen status is the least advanced of its live lines (for dashboards and filters). */
export async function syncKitchenStatus(tx: Tx, orderId: string) {
  const items = await tx.orderItem.findMany({ where: { orderId, voidedAt: null }, select: { kitchenStatus: true } });
  const least = items.length
    ? KITCHEN_ORDER[Math.min(...items.map((i) => KITCHEN_ORDER.indexOf(i.kitchenStatus)))]
    : "SERVED";
  await tx.order.update({ where: { id: orderId }, data: { kitchenStatus: least } });
}

async function resolveTable(tx: Tx, input: CreateOrderInput) {
  if (!input.tableId) return null;
  if (input.orderType !== "DINE_IN") throw new ApiError(400, "Only dine-in orders can be seated at a table");
  // Lock the table so two tills cannot open a tab on it at the same moment.
  await tx.$queryRaw`SELECT id FROM "DiningTable" WHERE id = ${input.tableId} FOR UPDATE`;
  const table = await tx.diningTable.findUnique({ where: { id: input.tableId } });
  if (!table || !table.active) throw new ApiError(409, "That table no longer exists. Refresh the page.");
  if (input.open) {
    const busy = await tx.order.findFirst({ where: { tableId: table.id, status: "OPEN" }, select: { orderNumber: true } });
    if (busy) throw new ApiError(409, `${table.name} already has an open tab (#${busy.orderNumber})`);
  }
  return table;
}

export async function createOrder(input: CreateOrderInput, userId: string, settings: AppSettings) {
  if (input.discount?.type === "PERCENT" && input.discount.value > 100) {
    throw new ApiError(400, "Discount cannot exceed 100%");
  }
  if (!input.open && input.payments.length === 0 && !input.redeemPoints) throw new ApiError(400, "Add a payment");
  if (input.open && input.redeemPoints) throw new ApiError(400, "Points are used when the tab is paid");

  return prisma.$transaction(async (tx) => {
    // Payments land on the cashier's open cash drawer shift.
    const shiftId = input.open ? null : await shiftForPayment(tx, userId, settings.requireShift);
    const table = await resolveTable(tx, input);
    const customerId = await requireCustomer(tx, input.customerId);
    const { lines, costOf } = await priceLines(tx, input.items, settings);

    // A tab is billed later, so discounts and tips are only applied when it is paid.
    const discount = input.open ? null : (input.discount ?? null);
    const totals = computeTotals({ lines, discount, taxRate: settings.taxRate, tip: input.open ? 0 : input.tip });
    const rules = loyaltyRules(settings);
    const redeem = await prepareRedeem(tx, customerId, input.open ? undefined : input.redeemPoints, totals.total, rules);
    const payments = redeem.value ? [...input.payments, { method: PaymentMethod.LOYALTY, amount: redeem.value }] : input.payments;
    const settlement = input.open ? null : settlePayments(totals.total, payments);
    if (settlement && !settlement.balanced) {
      throw new ApiError(
        400,
        settlement.remaining > 0
          ? `Payments are short by ${settlement.remaining.toFixed(2)}`
          : `Payments exceed the total by ${(-settlement.remaining).toFixed(2)}`,
      );
    }
    if (settlement?.tenderShort) throw new ApiError(400, "Cash tendered is less than the cash amount due");

    // Deduct stock before taking the order-number lock so failing sales never queue on it.
    await deductLines(tx, lines, settings);

    const counter = await tx.counter.upsert({
      where: { id: "orderNumber" },
      update: { value: { increment: 1 } },
      create: { id: "orderNumber", value: 1001 },
    });

    const order = await tx.order.create({
      data: {
        orderNumber: counter.value,
        status: input.open ? "OPEN" : "COMPLETED",
        paidAt: input.open ? null : new Date(),
        orderType: input.orderType,
        tableId: table?.id ?? null,
        customerId,
        tableNumber: input.orderType === "DINE_IN" ? (table?.name ?? input.tableNumber ?? null) || null : null,
        note: input.note || null,
        subtotal: totals.subtotal,
        discountType: totals.discount > 0 ? input.discount!.type : null,
        discountValue: totals.discount > 0 ? input.discount!.value : null,
        discount: totals.discount,
        tax: totals.tax,
        tip: totals.tip,
        total: totals.total,
        amountTendered: settlement?.amountTendered ?? null,
        changeDue: settlement?.changeDue ?? null,
        createdById: userId,
        payments: settlement
          ? { create: payments.map((p) => ({ method: p.method, amount: p.amount, shiftId })) }
          : undefined,
      },
    });
    await writeRound(tx, order, 1, lines, costOf, userId);
    if (!input.open) {
      const { earned } = await settleLoyalty(tx, {
        customerId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        redeemed: redeem.points,
        earnBase: totals.subtotal - totals.discount - redeem.value,
        rules,
        userId,
      });
      return { ...order, pointsEarned: earned, pointsUsed: redeem.points };
    }
    return order;
  }, TX_OPTIONS);
}

/** Sends another round to the kitchen on an open tab. */
export async function addItems(orderId: string, input: z.infer<typeof addItemsSchema>, userId: string, settings: AppSettings) {
  return prisma.$transaction(async (tx) => {
    const order = await requireOpen(tx, orderId);
    const customerId = await requireCustomer(tx, input.customerId);
    await addRound(tx, order, input.items, userId, settings);
    const { totals } = await liveTotals(tx, orderId, settings.taxRate);
    return tx.order.update({
      where: { id: orderId },
      data: {
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.total,
        kitchenStatus: "NEW",
        ...(customerId ? { customerId } : {}),
      },
    });
  }, TX_OPTIONS);
}

async function addRound(tx: Tx, order: { id: string; orderNumber: number }, items: LineInput[], userId: string, settings: AppSettings) {
  const { lines, costOf } = await priceLines(tx, items, settings);
  await deductLines(tx, lines, settings);
  const last = await tx.orderItem.aggregate({ where: { orderId: order.id }, _max: { round: true } });
  await writeRound(tx, order, (last._max.round ?? 0) + 1, lines, costOf, userId);
}

/** Settles an open tab: sends anything unsent, applies discount and tip, records payments. */
export async function payOrder(orderId: string, input: z.infer<typeof payOrderSchema>, userId: string, settings: AppSettings) {
  if (input.discount?.type === "PERCENT" && input.discount.value > 100) {
    throw new ApiError(400, "Discount cannot exceed 100%");
  }
  return prisma.$transaction(async (tx) => {
    const order = await requireOpen(tx, orderId);
    const shiftId = await shiftForPayment(tx, userId, settings.requireShift);
    const customerId = (await requireCustomer(tx, input.customerId)) ?? order.customerId;
    const rules = loyaltyRules(settings);
    if (input.payments.length === 0 && !input.redeemPoints) throw new ApiError(400, "Add a payment");
    // Lock the guest before the new round touches stock (same order as a new sale).
    await prepareRedeem(tx, customerId, undefined, 0, rules);
    if (input.items.length) await addRound(tx, order, input.items, userId, settings);

    const { totals, count } = await liveTotals(tx, orderId, settings.taxRate, input.discount ?? null, input.tip);
    if (count === 0) throw new ApiError(400, "Nothing left to pay for. Void the tab instead.");
    const redeem = await prepareRedeem(tx, customerId, input.redeemPoints, totals.total, rules);
    const payments = redeem.value ? [...input.payments, { method: PaymentMethod.LOYALTY, amount: redeem.value }] : input.payments;
    const settlement = settlePayments(totals.total, payments);
    if (!settlement.balanced) {
      throw new ApiError(
        400,
        settlement.remaining > 0
          ? `Payments are short by ${settlement.remaining.toFixed(2)}`
          : `Payments exceed the total by ${(-settlement.remaining).toFixed(2)}`,
      );
    }
    if (settlement.tenderShort) throw new ApiError(400, "Cash tendered is less than the cash amount due");

    const paid = await tx.order.update({
      where: { id: orderId },
      data: {
        status: "COMPLETED",
        paidAt: new Date(),
        ...(customerId ? { customerId } : {}),
        subtotal: totals.subtotal,
        discountType: totals.discount > 0 ? input.discount!.type : null,
        discountValue: totals.discount > 0 ? input.discount!.value : null,
        discount: totals.discount,
        tax: totals.tax,
        tip: totals.tip,
        total: totals.total,
        amountTendered: settlement.amountTendered,
        changeDue: settlement.changeDue,
        payments: { create: payments.map((p) => ({ method: p.method, amount: p.amount, shiftId })) },
      },
    });
    if (input.items.length) await syncKitchenStatus(tx, orderId);
    const { earned } = await settleLoyalty(tx, {
      customerId,
      orderId,
      orderNumber: order.orderNumber,
      redeemed: redeem.points,
      earnBase: totals.subtotal - totals.discount - redeem.value,
      rules,
      userId,
    });
    return { ...paid, pointsEarned: earned, pointsUsed: redeem.points };
  }, TX_OPTIONS);
}

/** Cancels one line on an open tab, returning its ingredients to stock. */
export async function voidItem(
  orderId: string,
  itemId: string,
  input: z.infer<typeof voidItemSchema>,
  userId: string,
  settings: AppSettings,
) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.status !== "OPEN") {
      throw new ApiError(409, "Only lines on an open tab can be cancelled. Void the whole order instead.");
    }
    const { count } = await tx.orderItem.updateMany({
      where: { id: itemId, orderId, voidedAt: null },
      data: { voidedAt: new Date(), voidReason: input.reason },
    });
    if (count === 0) throw new ApiError(409, "That line was already cancelled");
    const item = await tx.orderItem.findUniqueOrThrow({ where: { id: itemId } });

    let restocked = false;
    if (input.restock) {
      const taken = await tx.stockMovement.findMany({ where: { orderItemId: itemId, type: "SALE" } });
      for (const m of [...taken].sort((a, b) => a.inventoryItemId.localeCompare(b.inventoryItemId))) {
        await tx.inventoryItem.update({ where: { id: m.inventoryItemId }, data: { quantity: { increment: -Number(m.quantity) } } });
      }
      if (taken.length) {
        restocked = true;
        await tx.stockMovement.createMany({
          data: taken.map((m) => ({
            inventoryItemId: m.inventoryItemId,
            type: "VOID_RETURN" as const,
            quantity: -Number(m.quantity),
            unitCost: m.unitCost,
            orderId,
            orderItemId: itemId,
            userId,
            note: `Cancelled ${item.quantity} × ${item.name} on #${order.orderNumber}`,
          })),
        });
      }
    }

    const { totals } = await liveTotals(tx, orderId, settings.taxRate);
    const updated = await tx.order.update({
      where: { id: orderId },
      data: { subtotal: totals.subtotal, tax: totals.tax, total: totals.total },
    });
    await syncKitchenStatus(tx, orderId);
    await audit(
      {
        userId,
        action: "order.item.void",
        entity: "Order",
        entityId: orderId,
        summary: `Cancelled ${item.quantity} × ${item.name} (${Number(item.lineTotal).toFixed(2)}) on open tab #${order.orderNumber}: ${input.reason}${restocked ? " · restocked" : ""}`,
      },
      tx,
    );
    return updated;
  }, TX_OPTIONS);
}

export async function voidOrder(orderId: string, input: z.infer<typeof voidOrderSchema>, userId: string) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      // An order with refunds is settled by refunding the rest, so money is never paid back twice.
      where: { id: orderId, status: { in: ["COMPLETED", "OPEN"] }, refunded: 0 },
      data: {
        status: "VOIDED",
        voidedAt: new Date(),
        voidedById: userId,
        voidReason: input.reason,
        kitchenStatus: "SERVED",
      },
    });
    if (count === 0) {
      const exists = await tx.order.findUnique({ where: { id: orderId }, select: { status: true, refunded: true } });
      if (exists && exists.status !== "VOIDED" && Number(exists.refunded) > 0) {
        throw new ApiError(409, "This order has refunds. Refund the rest instead of voiding it.");
      }
      throw new ApiError(exists ? 409 : 404, exists ? "Order is already voided" : "Order not found");
    }
    await tx.orderItem.updateMany({ where: { orderId }, data: { kitchenStatus: "SERVED" } });

    let order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    // Before restocking, so the guest's row is locked ahead of stock rows as in a sale.
    await reverseLoyalty(tx, orderId, order.orderNumber, userId);
    let restocked = false;

    if (input.restock) {
      // Lines cancelled earlier were already restocked on their own.
      const sales = await tx.stockMovement.findMany({
        where: { orderId, type: "SALE", OR: [{ orderItemId: null }, { orderItem: { voidedAt: null } }] },
      });
      for (const m of [...sales].sort((a, b) => a.inventoryItemId.localeCompare(b.inventoryItemId))) {
        await tx.inventoryItem.update({
          where: { id: m.inventoryItemId },
          data: { quantity: { increment: -Number(m.quantity) } },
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
            orderItemId: m.orderItemId,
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
