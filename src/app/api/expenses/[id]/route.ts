import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { describeChanges } from "@/lib/audit-diff";
import { ymdToDateColumn } from "@/lib/dates";
import { assertNotFuture, expenseSchema } from "@/lib/expenses";
import { canUseBranch } from "@/lib/branch";
import { ApiError } from "@/lib/api";

export const PATCH = route<{ id: string }>("expenses", async ({ req, params, session }) => {
  const body = await parseBody(req, expenseSchema.partial());
  await assertNotFuture(body.date);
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
  const branchIds = [before.branchId, expense.branchId].filter((id): id is string => !!id);
  const branchNames = new Map(
    (await prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true } })).map((b) => [b.id, b.name]),
  );
  const changes = describeChanges(before, expense, ["amount", "date", "category", "note", "branchId"], {
    names: { branchId: "branch" },
    show: {
      branchId: (id) => (typeof id === "string" ? (branchNames.get(id) ?? id) : "whole restaurant"),
      category: (c) => String(c).toLowerCase(),
    },
  });
  await audit({
    userId: session.user.id,
    action: "expense.update",
    entity: "Expense",
    entityId: expense.id,
    summary: `Edited ${expense.category.toLowerCase()} expense of ${expense.amount.toFixed(2)}: ${changes || "no changes"}`,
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
