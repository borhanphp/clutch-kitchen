import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { ymdToDateColumn } from "@/lib/dates";
import { expenseSchema } from "@/lib/expenses";

export const PATCH = route<{ id: string }>("expenses", async ({ req, params, session }) => {
  const body = await parseBody(req, expenseSchema.partial());
  const before = await prisma.expense.findUniqueOrThrow({ where: { id: params.id } });
  const expense = await prisma.expense.update({
    where: { id: params.id },
    data: {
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
