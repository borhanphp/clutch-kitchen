import { z } from "zod";
import { SupplierPaymentMethod } from "@prisma/client";
import { prisma, type Tx } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { round2 } from "@/lib/pricing";
import { todayYmd, ymdInZone, ymdToDateColumn } from "@/lib/dates";
import { getSettings } from "@/lib/settings";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };
const DAY = 86_400_000;

export const supplierPaymentSchema = z.object({
  amount: z.number().positive("Enter an amount").max(100_000_000),
  method: z.nativeEnum(SupplierPaymentMethod),
  reference: z
    .string()
    .trim()
    .max(60)
    .transform((v) => v || null)
    .optional(),
  note: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null)
    .optional(),
  // Cash taken from the cashier's drawer during their open shift.
  fromTill: z.boolean().default(false),
});

/** How a delivery was paid for when it arrived. */
export const deliveryPaymentSchema = z.object({
  paid: z.number().nonnegative().max(100_000_000),
  fromTill: z.boolean().default(false),
});

/** The cashier's open shift, locked so its closing count waits for this cash to be recorded. */
async function lockTill(tx: Tx, userId: string, branchId: string) {
  // Branch ids are unique across organizations, so the branch filter also keeps this to one tenant.
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Shift"
    WHERE "openedById" = ${userId} AND "branchId" = ${branchId} AND "closedAt" IS NULL
    LIMIT 1 FOR SHARE`;
  if (!rows[0]) throw new ApiError(409, "Open a shift to pay from the till, or untick it");
  return rows[0].id;
}

/** Records cash leaving the till for a supplier as a pay-out on the cashier's shift. */
export async function payOutFromTill(tx: Tx, userId: string, branchId: string, amount: number, reason: string) {
  const shiftId = await lockTill(tx, userId, branchId);
  return tx.cashMovement.create({ data: { shiftId, userId, type: "PAY_OUT", amount: round2(amount), reason: reason.slice(0, 200) } });
}

/** Due date for an unpaid delivery: the supplier's payment terms after the day it arrived (restaurant time). */
export function dueDateFor(receivedAt: Date, termsDays: number | null, timeZone = "UTC") {
  return ymdToDateColumn(ymdInZone(new Date(receivedAt.getTime() + (termsDays ?? 0) * DAY), timeZone));
}

export type UnpaidBill = {
  purchaseId: string | null; // null: the opening balance
  date: Date;
  dueAt: Date;
  reference: string | null;
  amount: number; // what was put on account
  remaining: number; // still unpaid after payments, oldest first
};

export type SupplierDues = { owed: number; overdue: number; credit: number; bills: UnpaidBill[] };

type Debt = Omit<UnpaidBill, "remaining">;

/** Payments clear the oldest bills first; what is left are the unpaid bills. */
export function settle(debts: Debt[], paid: number, today: Date): SupplierDues {
  const sorted = [...debts].sort((a, b) => a.date.getTime() - b.date.getTime());
  let pool = round2(paid);
  const bills: UnpaidBill[] = [];
  for (const d of sorted) {
    const cleared = Math.min(pool, d.amount);
    pool = round2(pool - cleared);
    const remaining = round2(d.amount - cleared);
    if (remaining > 0) bills.push({ ...d, remaining });
  }
  const owed = round2(bills.reduce((s, b) => s + b.remaining, 0));
  const overdue = round2(bills.filter((b) => b.dueAt.getTime() < today.getTime()).reduce((s, b) => s + b.remaining, 0));
  return { owed, overdue, credit: pool, bills };
}

/** What we owe each supplier. Pass ids to limit it, or nothing for every supplier. */
export async function supplierDues(ids?: string[]): Promise<Map<string, SupplierDues>> {
  const where = ids ? { id: { in: ids } } : {};
  const [suppliers, purchases, payments] = await Promise.all([
    prisma.supplier.findMany({ where, select: { id: true, createdAt: true, openingBalance: true, paymentTermsDays: true } }),
    prisma.purchase.findMany({
      where: { amountDue: { gt: 0 }, supplierId: ids ? { in: ids } : { not: null } },
      select: { id: true, supplierId: true, receivedAt: true, amountDue: true, dueAt: true, reference: true },
    }),
    prisma.supplierPayment.groupBy({ by: ["supplierId"], where: ids ? { supplierId: { in: ids } } : {}, _sum: { amount: true } }),
  ]);
  const { timezone } = await getSettings();
  const todayUtc = ymdToDateColumn(todayYmd(timezone));
  const paid = new Map(payments.map((p) => [p.supplierId, Number(p._sum.amount ?? 0)]));
  const debts = new Map<string, Debt[]>();
  for (const s of suppliers) {
    const opening = Number(s.openingBalance);
    debts.set(
      s.id,
      opening > 0
        ? [{ purchaseId: null, date: s.createdAt, dueAt: dueDateFor(s.createdAt, s.paymentTermsDays, timezone), reference: null, amount: opening }]
        : [],
    );
  }
  for (const p of purchases) {
    debts.get(p.supplierId!)?.push({
      purchaseId: p.id,
      date: p.receivedAt,
      dueAt: p.dueAt ?? dueDateFor(p.receivedAt, null, timezone),
      reference: p.reference,
      amount: Number(p.amountDue),
    });
  }
  return new Map(suppliers.map((s) => [s.id, settle(debts.get(s.id) ?? [], paid.get(s.id) ?? 0, todayUtc)]));
}

export async function recordSupplierPayment(supplierId: string, input: z.infer<typeof supplierPaymentSchema>, userId: string) {
  const branchId = await currentBranchId();
  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.findUnique({ where: { id: supplierId }, select: { name: true } });
    if (!supplier) throw new ApiError(404, "Supplier not found");
    if (input.fromTill && input.method !== "CASH") throw new ApiError(400, "Only cash can come from the till");
    const movement = input.fromTill ? await payOutFromTill(tx, userId, branchId, input.amount, `Paid ${supplier.name}`) : null;
    const payment = await tx.supplierPayment.create({
      data: {
        branchId,
        supplierId,
        amount: round2(input.amount),
        method: input.method,
        reference: input.reference ?? null,
        note: input.note ?? null,
        cashMovementId: movement?.id ?? null,
        createdById: userId,
      },
    });
    await audit(
      {
        userId,
        action: "supplier.payment",
        entity: "Supplier",
        entityId: supplierId,
        summary: `Paid ${supplier.name} ${round2(input.amount).toFixed(2)} by ${input.method.toLowerCase()}${input.fromTill ? " from the till" : ""}${input.reference ? ` (ref ${input.reference})` : ""}`,
      },
      tx,
    );
    return payment;
  }, TX_OPTIONS);
}

export async function deleteSupplierPayment(paymentId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.supplierPayment.findUnique({
      where: { id: paymentId },
      include: { supplier: { select: { name: true } }, cashMovement: { select: { id: true, shiftId: true } } },
    });
    if (!payment) throw new ApiError(404, "Payment not found");
    if (payment.cashMovement) {
      const [shift] = await tx.$queryRaw<{ closedAt: Date | null }[]>`
        SELECT "closedAt" FROM "Shift" WHERE "id" = ${payment.cashMovement.shiftId} FOR UPDATE`;
      // The drawer was counted with this cash already gone; changing it now would break the shift report.
      if (shift?.closedAt) {
        throw new ApiError(409, "This cash left the till on a shift that is already closed, so it cannot be removed");
      }
      await tx.cashMovement.delete({ where: { id: payment.cashMovement.id } });
    }
    await tx.supplierPayment.delete({ where: { id: paymentId } });
    await audit(
      {
        userId,
        action: "supplier.paymentDelete",
        entity: "Supplier",
        entityId: payment.supplierId,
        summary: `Removed a ${Number(payment.amount).toFixed(2)} payment to ${payment.supplier.name} made ${payment.paidAt.toISOString().slice(0, 10)}`,
      },
      tx,
    );
  }, TX_OPTIONS);
}
