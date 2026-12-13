import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma, type Tx } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { phoneProblem } from "@/lib/phone";

/** Phones are matched on their last 10 digits, so local and international forms find the same guest. */
// Guests and staff share one rule for matching phone numbers.
export { phoneKey } from "@/lib/login-id";
import { phoneKey } from "@/lib/login-id";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();

export const customerSchema = z.object({
  name: optionalText(80),
  phone: z
    .string()
    .trim()
    .max(30)
    .min(1, "Enter a phone number")
    .superRefine((v, ctx) => {
      const problem = phoneProblem(v);
      if (problem) ctx.addIssue({ code: "custom", message: problem });
    }),
  email: z
    .union([z.literal(""), z.string().trim().email("Enter a valid email")])
    .transform((v) => v || null)
    .nullable()
    .optional(),
  address: optionalText(300),
  note: optionalText(500),
});

export type CustomerSummary = {
  id: string;
  name: string | null;
  phone: string;
  visits: number;
  spent: number;
  lastVisit: string | null;
  points: number;
};

/** Visits and spend per customer, counting paid orders only. */
export async function customerStats(ids: string[]) {
  if (!ids.length) return new Map<string, { visits: number; spent: number; lastVisit: Date | null }>();
  const rows = await prisma.order.groupBy({
    by: ["customerId"],
    where: { customerId: { in: ids }, status: "COMPLETED" },
    _count: { _all: true },
    _sum: { total: true, refunded: true },
    _max: { paidAt: true },
  });
  return new Map(
    rows.map((r) => [r.customerId!, { visits: r._count._all, spent: Number(r._sum.total ?? 0) - Number(r._sum.refunded ?? 0), lastVisit: r._max.paidAt }]),
  );
}

/** Till search: digits look up the phone, anything else the name. */
export async function searchCustomers(q: string, take = 8): Promise<CustomerSummary[]> {
  const term = q.trim();
  if (!term) return [];
  const digits = term.replace(/\D/g, "");
  const where: Prisma.CustomerWhereInput =
    digits.length >= 3 && digits.length >= term.replace(/[\s+()-]/g, "").length
      ? { phoneKey: { contains: phoneKey(digits) } }
      : { name: { contains: term, mode: "insensitive" } };
  const customers = await prisma.customer.findMany({ where, take, orderBy: { updatedAt: "desc" } });
  const stats = await customerStats(customers.map((c) => c.id));
  return customers.map((c) => {
    const s = stats.get(c.id);
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      visits: s?.visits ?? 0,
      spent: s?.spent ?? 0,
      lastVisit: s?.lastVisit?.toISOString() ?? null,
      points: c.points,
    };
  });
}

/** Checks a customer picked at the till still exists. */
export async function requireCustomer(tx: Tx, customerId: string | undefined | null) {
  if (!customerId) return null;
  const c = await tx.customer.findUnique({ where: { id: customerId }, select: { id: true } });
  if (!c) throw new ApiError(409, "That customer no longer exists. Pick them again.");
  return c.id;
}
