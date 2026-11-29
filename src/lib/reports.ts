import { prisma } from "@/lib/prisma";
import { hourInZone, labelForDay, ymdInZone, ymdToDateColumn, type ResolvedRange } from "@/lib/dates";
import { round2 } from "@/lib/pricing";

export type SeriesPoint = {
  key: string;
  label: string;
  netSales: number;
  orders: number;
  cogs: number;
  expenses: number;
  grossProfit: number;
  netProfit: number;
};

export type Report = Awaited<ReturnType<typeof getReport>>;

type Bucket = { amount: number; count: number };
const bump = (map: Map<string, Bucket>, key: string, amount: number, count = 1) => {
  const b = map.get(key) ?? { amount: 0, count: 0 };
  b.amount += amount;
  b.count += count;
  map.set(key, b);
};

export async function getReport(
  range: ResolvedRange,
  timezone: string,
  { includeProfit }: { includeProfit: boolean },
) {
  const window = { gte: range.start, lte: range.end };
  const [orders, voided, expenses, waste] = await Promise.all([
    prisma.order.findMany({
      where: { status: "COMPLETED", createdAt: window },
      select: {
        createdAt: true,
        subtotal: true,
        discount: true,
        tax: true,
        tip: true,
        total: true,
        orderType: true,
        createdBy: { select: { name: true } },
        items: {
          select: {
            menuItemId: true,
            name: true,
            quantity: true,
            lineTotal: true,
            cogs: true,
            menuItem: { select: { category: { select: { name: true } } } },
          },
        },
        payments: { select: { method: true, amount: true } },
      },
    }),
    prisma.order.aggregate({
      where: { status: "VOIDED", createdAt: window },
      _count: true,
      _sum: { total: true },
    }),
    includeProfit
      ? prisma.expense.findMany({
          where: {
            date: { gte: ymdToDateColumn(range.fromYmd), lte: ymdToDateColumn(range.toYmd) },
          },
          select: { category: true, amount: true, date: true },
        })
      : Promise.resolve([]),
    includeProfit
      ? prisma.stockMovement.findMany({
          where: { type: "WASTE", createdAt: window },
          select: { quantity: true, unitCost: true },
        })
      : Promise.resolve([]),
  ]);

  const hourly = range.days.length === 1;
  const series = new Map<string, SeriesPoint>();
  if (hourly) {
    for (let h = 0; h < 24; h++) {
      const label = `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`;
      series.set(String(h), emptyPoint(String(h), label));
    }
  } else {
    for (const d of range.days) series.set(d, emptyPoint(d, labelForDay(d, range.days.length > 14)));
  }

  let grossSales = 0;
  let discounts = 0;
  let tax = 0;
  let tips = 0;
  let collected = 0;
  let cogs = 0;
  const payments = new Map<string, Bucket>();
  const staff = new Map<string, Bucket>();
  const orderTypes = new Map<string, Bucket>();
  const categories = new Map<string, Bucket>();
  const items = new Map<string, { name: string; qty: number; revenue: number; cogs: number }>();

  for (const o of orders) {
    const sub = Number(o.subtotal);
    const disc = Number(o.discount);
    const net = sub - disc;
    const orderCogs = o.items.reduce((s, i) => s + Number(i.cogs), 0);
    grossSales += sub;
    discounts += disc;
    tax += Number(o.tax);
    tips += Number(o.tip);
    collected += Number(o.total);
    cogs += orderCogs;

    const key = hourly ? String(hourInZone(o.createdAt, timezone)) : ymdInZone(o.createdAt, timezone);
    const point = series.get(key);
    if (point) {
      point.netSales += net;
      point.orders += 1;
      point.cogs += orderCogs;
    }

    for (const p of o.payments) bump(payments, p.method, Number(p.amount));
    bump(staff, o.createdBy.name, net);
    bump(orderTypes, o.orderType, net);

    // Spread the order discount across lines so item revenue sums to net sales.
    const ratio = sub > 0 ? net / sub : 0;
    for (const i of o.items) {
      const revenue = Number(i.lineTotal) * ratio;
      bump(categories, i.menuItem.category.name, revenue, i.quantity);
      const it = items.get(i.menuItemId) ?? { name: i.name, qty: 0, revenue: 0, cogs: 0 };
      it.qty += i.quantity;
      it.revenue += revenue;
      it.cogs += Number(i.cogs);
      items.set(i.menuItemId, it);
    }
  }

  let expenseTotal = 0;
  const expenseCats = new Map<string, Bucket>();
  for (const e of expenses) {
    const amt = Number(e.amount);
    expenseTotal += amt;
    bump(expenseCats, e.category, amt);
    if (!hourly) {
      const point = series.get(e.date.toISOString().slice(0, 10));
      if (point) point.expenses += amt;
    }
  }
  const wasteCost = waste.reduce((s, m) => s + Math.abs(Number(m.quantity)) * Number(m.unitCost), 0);

  const netSales = grossSales - discounts;
  const grossProfit = netSales - cogs;
  const orderCount = orders.length;

  const toList = (m: Map<string, Bucket>) =>
    [...m]
      .map(([name, b]) => ({ name, amount: round2(b.amount), count: b.count }))
      .sort((a, b) => b.amount - a.amount);

  return {
    range: {
      period: range.period,
      fromYmd: range.fromYmd,
      toYmd: range.toYmd,
      start: range.start.toISOString(),
      end: range.end.toISOString(),
    },
    granularity: hourly ? ("hour" as const) : ("day" as const),
    sales: {
      grossSales: round2(grossSales),
      discounts: round2(discounts),
      netSales: round2(netSales),
      tax: round2(tax),
      tips: round2(tips),
      collected: round2(collected),
      orderCount,
      avgTicket: orderCount ? round2(netSales / orderCount) : 0,
    },
    profit: includeProfit
      ? {
          cogs: round2(cogs),
          grossProfit: round2(grossProfit),
          grossMargin: netSales > 0 ? grossProfit / netSales : 0,
          expenses: round2(expenseTotal),
          waste: round2(wasteCost),
          netProfit: round2(grossProfit - expenseTotal - wasteCost),
        }
      : null,
    voids: { count: voided._count, amount: round2(Number(voided._sum.total ?? 0)) },
    series: [...series.values()].map((p) => ({
      ...p,
      netSales: round2(p.netSales),
      cogs: includeProfit ? round2(p.cogs) : 0,
      expenses: includeProfit ? round2(p.expenses) : 0,
      grossProfit: includeProfit ? round2(p.netSales - p.cogs) : 0,
      netProfit: includeProfit ? round2(p.netSales - p.cogs - p.expenses) : 0,
    })),
    payments: toList(payments),
    staff: toList(staff),
    orderTypes: toList(orderTypes),
    categories: toList(categories),
    expensesByCategory: includeProfit ? toList(expenseCats) : [],
    topItems: [...items.values()]
      .map((i) => ({
        name: i.name,
        qty: i.qty,
        revenue: round2(i.revenue),
        cogs: includeProfit ? round2(i.cogs) : 0,
        margin: includeProfit && i.revenue > 0 ? (i.revenue - i.cogs) / i.revenue : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue),
  };
}

function emptyPoint(key: string, label: string): SeriesPoint {
  return { key, label, netSales: 0, orders: 0, cogs: 0, expenses: 0, grossProfit: 0, netProfit: 0 };
}
