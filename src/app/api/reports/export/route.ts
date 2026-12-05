import { prisma } from "@/lib/prisma";
import { route } from "@/lib/api";
import { resolveRange, ymdInZone } from "@/lib/dates";
import { getReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { toCsv } from "@/lib/csv";
import { getStockReport } from "@/lib/stock-report";

const TYPES = ["summary", "daily", "items", "orders", "stock"] as const;
type ExportType = (typeof TYPES)[number];

export const GET = route("reports:full", async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const type = (TYPES as readonly string[]).includes(sp.get("type") ?? "")
    ? (sp.get("type") as ExportType)
    : "summary";
  const settings = await getSettings();
  const range = resolveRange(sp.get("period"), sp.get("from"), sp.get("to"), settings.timezone);

  let rows: (string | number | null)[][];
  if (type === "stock") {
    const report = await getStockReport(range);
    rows = [
      ["Item", "Unit", "Opening", "Purchased", "POS sales", "Manual usage", "Void returns", "Waste", "Prep", "Adjusted", "Count variance", "Closing", "Unit cost", "Closing value"],
      ...report.rows.map((r) => [
        r.name,
        r.unit,
        r.opening,
        r.purchased,
        r.posUsed,
        r.manualUsed,
        r.voidReturned,
        r.wasted,
        r.prep,
        r.adjusted,
        r.countVariance,
        r.closing,
        r.unitCost,
        r.closingValue,
      ]),
      [],
      ["Menu item", "Sold on POS", "Entered manually"],
      ...report.menuItems.map((p) => [p.name, p.pos, p.manual]),
    ];
  } else if (type === "orders") {
    const orders = await prisma.order.findMany({
      where: { createdAt: { gte: range.start, lte: range.end } },
      orderBy: { createdAt: "asc" },
      include: { payments: true, createdBy: { select: { name: true } } },
    });
    rows = [
      ["Order #", "Date", "Status", "Type", "Table", "Staff", "Subtotal", "Discount", "Tax", "Tip", "Total", "Payments"],
      ...orders.map((o) => [
        o.orderNumber,
        `${ymdInZone(o.createdAt, settings.timezone)} ${o.createdAt.toLocaleTimeString("en-GB", { timeZone: settings.timezone })}`,
        o.status,
        o.orderType,
        o.tableNumber,
        o.createdBy.name,
        Number(o.subtotal),
        Number(o.discount),
        Number(o.tax),
        Number(o.tip),
        Number(o.total),
        o.payments.map((p) => `${p.method} ${Number(p.amount).toFixed(2)}`).join("; "),
      ]),
    ];
  } else {
    const report = await getReport(range, settings.timezone, { includeProfit: true });
    const p = report.profit!;
    if (type === "daily") {
      rows = [
        [report.granularity === "hour" ? "Hour" : "Date", "Orders", "Net sales", "COGS", "Gross profit", "Expenses", "Net profit"],
        ...report.series.map((s) => [s.key, s.orders, s.netSales, s.cogs, s.grossProfit, s.expenses, s.netProfit]),
      ];
    } else if (type === "items") {
      rows = [
        ["Item", "Qty sold", "Net revenue", "COGS", "Margin %"],
        ...report.topItems.map((i) => [i.name, i.qty, i.revenue, i.cogs, Math.round(i.margin * 1000) / 10]),
      ];
    } else {
      rows = [
        ["Metric", "Value"],
        ["From", range.fromYmd],
        ["To", range.toYmd],
        ["Currency", settings.currency],
        ["Orders", report.sales.orderCount],
        ["Gross sales", report.sales.grossSales],
        ["Discounts", report.sales.discounts],
        ["Refunds (sales part)", report.sales.refunds],
        ["Refunds paid back", report.sales.refundsPaid],
        ["Net sales", report.sales.netSales],
        ["Tax collected", report.sales.tax],
        ["Tips", report.sales.tips],
        ["Total collected", report.sales.collected],
        ["COGS", p.cogs],
        ["Gross profit", p.grossProfit],
        ["Expenses", p.expenses],
        ["Waste", p.waste],
        ["Net profit", p.netProfit],
        ["Voided orders", report.voids.count],
        ["Voided amount", report.voids.amount],
        [],
        ["Payment method", "Amount"],
        ...report.payments.map((x) => [x.name, x.amount]),
        [],
        ["Expense category", "Amount"],
        ...report.expensesByCategory.map((x) => [x.name, x.amount]),
      ];
    }
  }

  const filename = `${type}-${range.fromYmd}_to_${range.toYmd}.csv`;
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
});
