import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { todayYmd } from "@/lib/dates";
import { expenseWhere } from "@/lib/expenses";
import { ExpensesClient } from "./expenses-client";
import { titled } from "@/lib/i18n-server";
import { branchView } from "@/lib/branch";

export const generateMetadata = titled("Expenses");
const PAGE_SIZE = 25;

type SP = { category?: string; from?: string; to?: string; q?: string; page?: string; branch?: string };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireCapability("expenses");
  const sp = await searchParams;
  const settings = await getSettings();
  const page = Math.max(Number(sp.page) || 1, 1);
  const view = await branchView(sp.branch);
  const where = { ...expenseWhere(sp), ...view.where };

  const [expenses, total, sum, byCategory] = await Promise.all([
    prisma.expense.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: { createdBy: { select: { name: true } }, branch: { select: { name: true } } },
    }),
    prisma.expense.count({ where }),
    prisma.expense.aggregate({ where, _sum: { amount: true } }),
    prisma.expense.groupBy({ by: ["category"], where, _sum: { amount: true } }),
  ]);

  return (
    <ExpensesClient
      today={todayYmd(settings.timezone)}
      filters={{ category: sp.category ?? "", from: sp.from ?? "", to: sp.to ?? "", q: sp.q ?? "", branch: view.canAll ? view.selected : "" }}
      canAll={view.canAll}
      page={page}
      pageCount={Math.ceil(total / PAGE_SIZE)}
      total={total}
      sum={Number(sum._sum.amount ?? 0)}
      byCategory={byCategory
        .map((c) => ({ name: c.category, amount: Number(c._sum.amount ?? 0) }))
        .sort((a, b) => b.amount - a.amount)}
      expenses={expenses.map((e) => ({
        id: e.id,
        category: e.category,
        amount: Number(e.amount),
        date: e.date.toISOString().slice(0, 10),
        note: e.note,
        createdBy: e.createdBy.name,
        branchId: e.branchId,
        branchName: e.branch?.name ?? null,
      }))}
    />
  );
}
