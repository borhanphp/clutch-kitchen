import { z } from "zod";
import { CashMovementType, PaymentMethod } from "@prisma/client";
import { lockRow, prisma, type Tx } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { round2 } from "@/lib/pricing";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

const money = z.number().min(0).max(10_000_000);

export const openShiftSchema = z.object({
  openingCash: money,
  note: z.string().trim().max(200).optional(),
});

export const cashMovementSchema = z.object({
  type: z.nativeEnum(CashMovementType),
  amount: money.refine((v) => v > 0, "Enter an amount"),
  reason: z.string().trim().min(1, "Add a reason").max(200),
});

export const closeShiftSchema = z.object({
  countedCash: money,
  note: z.string().trim().max(300).optional(),
});

/**
 * The cashier's open shift, locked so a closing count cannot run while this payment is being taken.
 * Returns null when the cashier has none; throws when the restaurant requires one.
 */
export async function shiftForPayment(tx: Tx, userId: string, required: boolean, branchId: string) {
  // Branch ids are unique across organizations, so the branch filter also keeps this to one tenant.
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Shift"
    WHERE "openedById" = ${userId} AND "branchId" = ${branchId} AND "closedAt" IS NULL
    LIMIT 1 FOR SHARE`;
  const id = rows[0]?.id ?? null;
  if (!id && required) throw new ApiError(409, "Open a shift before taking payments");
  return id;
}

export async function openShift(userId: string, input: z.infer<typeof openShiftSchema>) {
  const branchId = await currentBranchId();
  return prisma.$transaction(async (tx) => {
    // Serialises shift opening per cashier so a double click cannot open two drawers.
    await lockRow(tx, "User", userId);
    // One open drawer per cashier at a time, whichever branch it is in.
    const existing = await tx.shift.findFirst({ where: { openedById: userId, closedAt: null }, select: { id: true } });
    if (existing) throw new ApiError(409, "You already have an open shift");
    const shift = await tx.shift.create({
      data: { branchId, openedById: userId, openingCash: round2(input.openingCash), note: input.note || null },
    });
    await audit(
      {
        userId,
        action: "shift.open",
        entity: "Shift",
        entityId: shift.id,
        summary: `Opened a shift with ${round2(input.openingCash).toFixed(2)} in the drawer`,
      },
      tx,
    );
    return shift;
  }, TX_OPTIONS);
}

async function lockOpenShift(tx: Tx, shiftId: string) {
  const found = await lockRow(tx, "Shift", shiftId);
  const shift = found
    ? await tx.shift.findUnique({ where: { id: shiftId }, select: { id: true, closedAt: true, openedById: true } })
    : null;
  if (!shift) throw new ApiError(404, "Shift not found");
  if (shift.closedAt) throw new ApiError(409, "This shift is already closed");
  return shift;
}

export async function recordCashMovement(shiftId: string, userId: string, input: z.infer<typeof cashMovementSchema>) {
  return prisma.$transaction(async (tx) => {
    await lockOpenShift(tx, shiftId);
    const movement = await tx.cashMovement.create({
      data: { shiftId, userId, type: input.type, amount: round2(input.amount), reason: input.reason },
    });
    await audit(
      {
        userId,
        action: input.type === "PAY_IN" ? "shift.payIn" : "shift.payOut",
        entity: "Shift",
        entityId: shiftId,
        summary: `${input.type === "PAY_IN" ? "Paid in" : "Paid out"} ${round2(input.amount).toFixed(2)}: ${input.reason}`,
      },
      tx,
    );
    return movement;
  }, TX_OPTIONS);
}

export type ShiftTotals = {
  openingCash: number;
  orders: number;
  sales: number;
  discounts: number;
  tips: number;
  tax: number;
  byMethod: { method: PaymentMethod; amount: number; count: number }[];
  cashSales: number;
  payIns: number;
  payOuts: number;
  // Cash handed back to guests from this drawer.
  cashRefunds: { count: number; amount: number };
  expectedCash: number;
  voided: { orders: number; amount: number };
};

/** Money taken on a shift. Voided orders are left out of the drawer: their cash was handed back. */
export async function shiftTotals(db: Tx | typeof prisma, shiftId: string, openingCash: number): Promise<ShiftTotals> {
  const [payments, movements, refunds] = await Promise.all([
    db.payment.findMany({
      where: { shiftId },
      select: {
        method: true,
        amount: true,
        order: { select: { id: true, status: true, total: true, discount: true, tip: true, tax: true } },
      },
    }),
    db.cashMovement.groupBy({ by: ["type"], where: { shiftId }, _sum: { amount: true } }),
    db.refund.aggregate({ where: { shiftId, method: "CASH" }, _count: true, _sum: { amount: true } }),
  ]);
  const refunded = round2(Number(refunds._sum.amount ?? 0));

  const byMethod = new Map<PaymentMethod, { amount: number; count: number }>();
  const orders = new Map<string, { total: number; discount: number; tip: number; tax: number }>();
  const voided = new Map<string, number>();
  for (const p of payments) {
    if (p.order.status === "VOIDED") {
      voided.set(p.order.id, Number(p.order.total));
      continue;
    }
    const m = byMethod.get(p.method) ?? { amount: 0, count: 0 };
    m.amount += Number(p.amount);
    m.count += 1;
    byMethod.set(p.method, m);
    orders.set(p.order.id, {
      total: Number(p.order.total),
      discount: Number(p.order.discount),
      tip: Number(p.order.tip),
      tax: Number(p.order.tax),
    });
  }
  const sum = (key: "total" | "discount" | "tip" | "tax") =>
    round2([...orders.values()].reduce((s, o) => s + o[key], 0));
  const moved = (type: CashMovementType) => round2(Number(movements.find((m) => m.type === type)?._sum.amount ?? 0));

  const cashSales = round2(byMethod.get("CASH")?.amount ?? 0);
  const payIns = moved("PAY_IN");
  const payOuts = moved("PAY_OUT");
  return {
    openingCash,
    orders: orders.size,
    sales: sum("total"),
    discounts: sum("discount"),
    tips: sum("tip"),
    tax: sum("tax"),
    byMethod: Object.values(PaymentMethod)
      .filter((method) => byMethod.has(method))
      .map((method) => ({ method, amount: round2(byMethod.get(method)!.amount), count: byMethod.get(method)!.count })),
    cashSales,
    payIns,
    payOuts,
    cashRefunds: { count: refunds._count, amount: refunded },
    expectedCash: round2(openingCash + cashSales + payIns - payOuts - refunded),
    voided: { orders: voided.size, amount: round2([...voided.values()].reduce((s, v) => s + v, 0)) },
  };
}

export async function closeShift(shiftId: string, userId: string, input: z.infer<typeof closeShiftSchema>) {
  return prisma.$transaction(async (tx) => {
    await lockOpenShift(tx, shiftId);
    const shift = await tx.shift.findUniqueOrThrow({ where: { id: shiftId }, include: { openedBy: { select: { name: true } } } });
    const totals = await shiftTotals(tx, shiftId, Number(shift.openingCash));
    const counted = round2(input.countedCash);
    const diff = round2(counted - totals.expectedCash);
    const closed = await tx.shift.update({
      where: { id: shiftId },
      data: {
        closedAt: new Date(),
        closedById: userId,
        expectedCash: totals.expectedCash,
        countedCash: counted,
        closeNote: input.note || null,
      },
    });
    const result = diff === 0 ? "drawer balanced" : diff > 0 ? `over by ${diff.toFixed(2)}` : `short by ${(-diff).toFixed(2)}`;
    await audit(
      {
        userId,
        action: "shift.close",
        entity: "Shift",
        entityId: shiftId,
        summary: `Closed ${shift.openedBy.name}'s shift: expected ${totals.expectedCash.toFixed(2)}, counted ${counted.toFixed(2)}, ${result}`,
      },
      tx,
    );
    return { ...closed, difference: diff };
  }, TX_OPTIONS);
}

/** A shift may be worked on by the cashier who opened it, or by anyone who sees the full reports. */
export async function shiftForUser(shiftId: string, userId: string, canManage: boolean) {
  const shift = await prisma.shift.findUnique({ where: { id: shiftId }, select: { openedById: true } });
  if (!shift || (shift.openedById !== userId && !canManage)) throw new ApiError(404, "Shift not found");
}

/** The signed-in cashier's open shift in the current branch with running totals, for the POS. */
export async function getMyShift(userId: string) {
  const shift = await prisma.shift.findFirst({ where: { openedById: userId, branchId: await currentBranchId(), closedAt: null } });
  if (!shift) return null;
  const totals = await shiftTotals(prisma, shift.id, Number(shift.openingCash));
  return { id: shift.id, openedAt: shift.openedAt.toISOString(), ...totals };
}

export type MyShift = NonNullable<Awaited<ReturnType<typeof getMyShift>>>;
