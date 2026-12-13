import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { ymdToDateColumn } from "@/lib/dates";
import { expenseSchema } from "@/lib/expenses";
import { canUseBranch } from "@/lib/branch";
import { ApiError } from "@/lib/api";

export const PATCH = route<{ id: string }>("expenses", async ({ req, params, session }) => {
  const body = await parseBody(req, expenseSchema.partial());
  const before = await prisma.expense.findUniqueOrThrow({ where: { id: params.id } });
  if (!(await canUseBranch(before.branchId))) throw new ApiError(404, "Expense not found");
  if (body.branchId !== undefined && !(await canUseBranch(body.branchId))) {
    throw new ApiError(403, "You cannot move expenses to that branch");
  }
  const expense = await prisma.expense.update({
    where: { id: params.id },
    data: {
      branchId: body.branchId,
      category: body.category,
      amount: body.amount,
      date: body.date ? ymdToDateColumn(body.date) : undefined,
      note: body.note === undefined ? undefined : body.note || null,
    },
  });
  await audit({
    userId: session.user.id,
    action: "expense.update",
    entity: "Expense",
    entityId: expense.id,
    summary: `Edited expense ${before.amount.toFixed(2)} → ${expense.amount.toFixed(2)} (${expense.category.toLowerCase()})`,
  });
  return expense;
});

export const DELETE = route<{ id: string }>("expenses", async ({ params, session }) => {
  const found = await prisma.expense.findUniqueOrThrow({ where: { id: params.id }, select: { branchId: true } });
  if (!(await canUseBranch(found.branchId))) throw new ApiError(404, "Expense not found");
  const expense = await prisma.expense.delete({ where: { id: params.id } });
  await audit({
    userId: session.user.id,
    action: "expense.delete",
    entity: "Expense",
    entityId: expense.id,
    summary: `Deleted ${expense.category.toLowerCase()} expense of ${expense.amount.toFixed(2)} dated ${expense.date.toISOString().slice(0, 10)}`,
  });
  return { ok: true };
});
