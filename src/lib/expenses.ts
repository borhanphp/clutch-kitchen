import { z } from "zod";
import { ExpenseCategory, type Prisma } from "@prisma/client";
import { isYmd, todayYmd, ymdToDateColumn } from "@/lib/dates";
import { ApiError } from "@/lib/api";
import { getSettings } from "@/lib/settings";

export const expenseSchema = z.object({
  category: z.nativeEnum(ExpenseCategory),
  amount: z.number().positive().max(10_000_000),
  date: z.string().refine((v) => isYmd(v), "Use a valid date (YYYY-MM-DD)"),
  note: z.string().trim().max(300).optional(),
  // Left out: the branch being worked in. null: the whole restaurant (owners only), e.g. head-office rent.
  branchId: z.string().min(1).nullable().optional(),
});

/** Expenses are money already spent: not dated after today, in the restaurant's time zone. */
export async function assertNotFuture(date: string | undefined) {
  if (!date) return;
  if (date > todayYmd((await getSettings()).timezone)) throw new ApiError(400, "An expense cannot be dated in the future.");
}

export type ExpenseFilters = {
  category?: string | null;
  from?: string | null;
  to?: string | null;
  q?: string | null;
};

export function expenseWhere(f: ExpenseFilters): Prisma.ExpenseWhereInput {
  const where: Prisma.ExpenseWhereInput = {};
  if (f.category && (Object.values(ExpenseCategory) as string[]).includes(f.category)) {
    where.category = f.category as ExpenseCategory;
  }
  if (isYmd(f.from) || isYmd(f.to)) {
    where.date = {
      ...(isYmd(f.from) ? { gte: ymdToDateColumn(f.from) } : {}),
      ...(isYmd(f.to) ? { lte: ymdToDateColumn(f.to) } : {}),
    };
  }
  if (f.q) where.note = { contains: f.q, mode: "insensitive" };
  return where;
}
