import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { lockRow, prisma, type Tx } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import type { AppSettings } from "@/lib/settings";
import { pointsEarned, pointsValue, type LoyaltyRules } from "@/lib/loyalty-math";
import { pointsToTakeBack } from "@/lib/refund-math";


export function loyaltyRules(settings: AppSettings): LoyaltyRules {
  return {
    enabled: settings.loyaltyEnabled,
    spendPerPoint: settings.loyaltySpendPerPoint,
    pointValue: settings.loyaltyPointValue,
    minRedeem: settings.loyaltyMinRedeem,
  };
}

async function lockCustomer(tx: Tx, customerId: string) {
  const found = await lockRow(tx, "Customer", customerId);
  const customer = found ? await tx.customer.findUnique({ where: { id: customerId }, select: { points: true } }) : null;
  if (!customer) throw new ApiError(409, "That customer no longer exists. Pick them again.");
  return customer.points;
}

/**
 * Checks the points a guest wants to use on this bill and returns what they are worth.
 * Locks the guest's balance until the sale commits, so two tills cannot spend the same points.
 */
export async function prepareRedeem(tx: Tx, customerId: string | null, points: number | undefined, billTotal: number, rules: LoyaltyRules) {
  // Always take the guest's lock here, before any stock rows, so every sale locks in the same order.
  const balance = customerId && rules.enabled ? await lockCustomer(tx, customerId) : 0;
  if (!points) return { points: 0, value: 0 };
  if (!rules.enabled) throw new ApiError(400, "Loyalty points are turned off");
  if (!customerId) throw new ApiError(400, "Pick the customer whose points to use");
  if (points > balance) throw new ApiError(409, `The customer only has ${balance} points`);
  if (points < rules.minRedeem) throw new ApiError(400, `Use at least ${rules.minRedeem} points at a time`);
  const value = pointsValue(points, rules);
  if (value > billTotal) throw new ApiError(400, "That is more points than the bill needs");
  return { points, value };
}

/** Writes the points used and earned on a paid order, and updates the guest's balance. */
export async function settleLoyalty(
  tx: Tx,
  args: { customerId: string | null; orderId: string; orderNumber: number; redeemed: number; earnBase: number; rules: LoyaltyRules; userId: string },
) {
  if (!args.customerId || !args.rules.enabled) return { earned: 0 };
  const earned = pointsEarned(args.earnBase, args.rules);
  const entries: Prisma.LoyaltyEntryCreateManyInput[] = [];
  if (args.redeemed) {
    entries.push({ customerId: args.customerId, type: "REDEEM", points: -args.redeemed, orderId: args.orderId, userId: args.userId, note: `Order #${args.orderNumber}` });
  }
  if (earned) {
    entries.push({ customerId: args.customerId, type: "EARN", points: earned, orderId: args.orderId, userId: args.userId, note: `Order #${args.orderNumber}` });
  }
  if (!entries.length) return { earned: 0 };
  // The guest's row was locked by prepareRedeem earlier in this transaction.
  await tx.loyaltyEntry.createMany({ data: entries });
  await tx.customer.update({ where: { id: args.customerId }, data: { points: { increment: earned - args.redeemed } } });
  return { earned };
}

/** A voided order gives back the points it used and takes back the points it earned. */
export async function reverseLoyalty(tx: Tx, orderId: string, orderNumber: number, userId: string) {
  const entries = await tx.loyaltyEntry.findMany({ where: { orderId }, select: { customerId: true, points: true } });
  const byCustomer = new Map<string, number>();
  for (const e of entries) byCustomer.set(e.customerId, (byCustomer.get(e.customerId) ?? 0) + e.points);
  for (const [customerId, net] of byCustomer) {
    if (net === 0) continue;
    await lockCustomer(tx, customerId);
    await tx.loyaltyEntry.create({ data: { customerId, type: "REVERSAL", points: -net, orderId, userId, note: `Void #${orderNumber}` } });
    // The balance may dip below zero if the earned points were already spent; the next visit makes it up.
    await tx.customer.update({ where: { id: customerId }, data: { points: { increment: -net } } });
  }
}

/**
 * A refund takes back the share of points the refunded money earned. Runs before any stock is touched,
 * so the guest's row is locked in the same order as in a sale.
 */
export async function refundLoyalty(
  tx: Tx,
  args: { orderId: string; orderNumber: number; refundedTotal: number; orderTotal: number; userId: string },
) {
  const entries = await tx.loyaltyEntry.findMany({ where: { orderId: args.orderId }, select: { customerId: true, type: true, points: true } });
  const earn = entries.filter((e) => e.type === "EARN");
  if (!earn.length) return 0;
  const customerId = earn[0].customerId;
  const earned = earn.reduce((s, e) => s + e.points, 0);
  const taken = -entries.filter((e) => e.type === "REVERSAL").reduce((s, e) => s + e.points, 0);
  const take = pointsToTakeBack(earned, args.refundedTotal, args.orderTotal) - taken;
  if (take <= 0) return 0;
  await lockCustomer(tx, customerId);
  await tx.loyaltyEntry.create({
    data: { customerId, type: "REVERSAL", points: -take, orderId: args.orderId, userId: args.userId, note: `Refund #${args.orderNumber}` },
  });
  await tx.customer.update({ where: { id: customerId }, data: { points: { increment: -take } } });
  return take;
}

export const adjustPointsSchema = z.object({
  points: z
    .number()
    .int("Whole points only")
    .refine((v) => v !== 0, "Enter the points to add or take away")
    .refine((v) => Math.abs(v) <= 1_000_000, "That is too many points"),
  note: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(200),
});

export async function adjustPoints(customerId: string, input: z.infer<typeof adjustPointsSchema>, userId: string) {
  return prisma.$transaction(async (tx) => {
    const balance = await lockCustomer(tx, customerId);
    if (balance + input.points < 0) throw new ApiError(400, `The customer only has ${balance} points`);
    await tx.loyaltyEntry.create({ data: { customerId, type: "ADJUST", points: input.points, note: input.note, userId } });
    const updated = await tx.customer.update({ where: { id: customerId }, data: { points: { increment: input.points } } });
    await audit(
      {
        userId,
        action: "customer.points",
        entity: "Customer",
        entityId: customerId,
        summary: `${input.points > 0 ? "Gave" : "Took"} ${Math.abs(input.points)} loyalty points (${input.note}); balance ${updated.points}`,
      },
      tx,
    );
    return updated;
  });
}
