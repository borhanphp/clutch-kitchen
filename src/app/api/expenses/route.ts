import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { ymdToDateColumn } from "@/lib/dates";
import { expenseSchema, expenseWhere } from "@/lib/expenses";

export const GET = route("expenses", async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const take = Math.min(Number(sp.get("take")) || 25, 100);
  const page = Math.max(Number(sp.get("page")) || 1, 1);
  const where = expenseWhere({
    category: sp.get("category"),
    from: sp.get("from"),
    to: sp.get("to"),
    q: sp.get("q"),
  });
  const [expenses, total, sum] = await Promise.all([
    prisma.expense.findMany({
      where,
      take,
      skip: (page - 1) * take,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: { createdBy: { select: { name: true } } },
    }),
    prisma.expense.count({ where }),
    prisma.expense.aggregate({ where, _sum: { amount: true } }),
  ]);
  return { expenses, total, page, take, sum: Number(sum._sum.amount ?? 0) };
});

export const POST = route("expenses", async ({ req, session }) => {
  const body = await parseBody(req, expenseSchema);
  const expense = await prisma.expense.create({
    data: {
      category: body.category,
      amount: body.amount,
      date: ymdToDateColumn(body.date),
      note: body.note || null,
      createdById: session.user.id,
    },
  });
  await audit({
    userId: session.user.id,
    action: "expense.create",
    entity: "Expense",
    entityId: expense.id,
    summary: `Recorded ${body.category.toLowerCase()} expense of ${body.amount.toFixed(2)} on ${body.date}`,
  });
  return NextResponse.json(expense, { status: 201 });
});
