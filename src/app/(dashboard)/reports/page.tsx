import { AlertTriangle, ArrowRight, CalendarRange, Download } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { RangeInputError, resolveRange, type ResolvedRange } from "@/lib/dates";
import { getReport } from "@/lib/reports";
import { cn, enumLabel, makeFormatter } from "@/lib/format";
import {
  BarList,
  Button,
  buttonClass,
  Card,
  CardHeader,
  PageHeader,
  Segmented,
  Stat,
  TableWrap,
  tbodyRow,
  td,
  th,
  theadRow,
} from "@/components/ui";
import { SalesChart } from "@/components/sales-chart";

export const metadata = { title: "Reports" };

const PERIODS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "last30", label: "Last 30 days" },
];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const session = await requireCapability("reports:today");
  const full = can(session.user.role, "reports:full");
  const sp = await searchParams;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);

  let range: ResolvedRange;
  let rangeError: string | null = null;
  try {
    range = full ? resolveRange(sp.period ?? "week", sp.from, sp.to, settings.timezone) : resolveRange("today", null, null, settings.timezone);
  } catch (e) {
    if (!(e instanceof RangeInputError)) throw e;
    rangeError = e.message;
    range = resolveRange("week", null, null, settings.timezone);
  }

  const report = await getReport(range, settings.timezone, { includeProfit: full });
  const { sales, profit } = report;
  const exportQs = new URLSearchParams({ period: range.period, ...(range.period === "custom" ? { from: range.fromYmd, to: range.toYmd } : {}) });
  const rangeLabel = range.fromYmd === range.toYmd ? fmt.calendarDate(range.fromYmd) : `${fmt.calendarDate(range.fromYmd)} – ${fmt.calendarDate(range.toYmd)}`;

  return (
    <div>
      <PageHeader
        eyebrow={rangeLabel}
        title="Sales & profit"
        description={full ? "Net sales exclude tax and tips. Voided orders are excluded." : "Today's sales. Profit figures are visible to managers."}
        actions={
          full ? (
            <details className="relative">
              <summary className={cn(buttonClass("secondary"), "cursor-pointer list-none")}>
                <Download className="size-4" aria-hidden /> Export CSV
              </summary>
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-line bg-surface p-1 shadow-pop">
                {[
                  ["summary", "P&L summary"],
                  ["daily", "Daily breakdown"],
                  ["items", "Item sales & margins"],
                  ["orders", "All orders"],
                ].map(([type, label]) => (
                  <a key={type} href={`/api/reports/export?type=${type}&${exportQs}`} className="block rounded-lg px-3 py-2 text-sm hover:bg-sunken">
                    {label}
                  </a>
                ))}
              </div>
            </details>
          ) : null
        }
      />

      {full ? (
        <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="overflow-x-auto">
            <Segmented active={range.period} items={PERIODS.map((p) => ({ ...p, href: `/reports?period=${p.id}` }))} />
          </div>
          <form action="/reports" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="period" value="custom" />
            <div
              className={cn(
                "flex h-9 items-center rounded-lg border bg-surface pl-2.5 transition focus-within:border-ink focus-within:ring-3 focus-within:ring-ink/10",
                range.period === "custom" ? "border-ink" : "border-line-strong",
              )}
            >
              <CalendarRange className="size-4 shrink-0 text-faint" aria-hidden />
              <input
                type="date"
                name="from"
                required
                aria-label="From date"
                defaultValue={range.fromYmd}
                max={range.toYmd}
                className="num h-full w-33 bg-transparent px-2 text-[13px] text-ink outline-none"
              />
              <ArrowRight className="size-3.5 shrink-0 text-faint" aria-hidden />
              <input
                type="date"
                name="to"
                required
                aria-label="To date"
                defaultValue={range.toYmd}
                className="num h-full w-33 bg-transparent px-2 text-[13px] text-ink outline-none"
              />
            </div>
            <Button type="submit" variant={range.period === "custom" ? "primary" : "secondary"}>
              Apply range
            </Button>
          </form>
        </div>
      ) : null}

      {rangeError ? (
        <p className="mb-4 flex items-center gap-2 rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">
          <AlertTriangle className="size-4" aria-hidden /> {rangeError}. Showing this week instead.
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat emphasis label="Net sales" value={fmt.money(sales.netSales)} sub={sales.discounts ? `${fmt.money(sales.grossSales)} gross − ${fmt.money(sales.discounts)} discounts` : `${sales.orderCount} orders`} />
        {profit ? (
          <>
            <Stat label="Gross profit" value={fmt.money(profit.grossProfit)} sub={`${fmt.percent(profit.grossMargin)} margin · COGS ${fmt.money(profit.cogs)}`} />
            <Stat label="Expenses & waste" value={fmt.money(profit.expenses + profit.waste)} sub={`${fmt.money(profit.expenses)} expenses · ${fmt.money(profit.waste)} waste`} />
            <Stat
              label="Net profit"
              value={fmt.money(profit.netProfit)}
              sub={
                <span className={profit.netProfit < 0 ? "font-medium text-bad" : "text-good"}>
                  {sales.netSales > 0 ? `${fmt.percent(profit.netProfit / sales.netSales)} of net sales` : "No sales yet"}
                </span>
              }
            />
          </>
        ) : (
          <>
            <Stat label="Orders" value={String(sales.orderCount)} />
            <Stat label="Average ticket" value={fmt.money(sales.avgTicket)} />
            <Stat label="Tips" value={fmt.money(sales.tips)} />
          </>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Mini label="Orders" value={String(sales.orderCount)} />
        <Mini label="Average ticket" value={fmt.money(sales.avgTicket)} />
        <Mini label="Tax collected" value={fmt.money(sales.tax)} />
        <Mini label="Tips" value={fmt.money(sales.tips)} />
        <Mini label="Voids" value={report.voids.count ? `${report.voids.count} · ${fmt.money(report.voids.amount)}` : "0"} tone={report.voids.count ? "bad" : undefined} />
      </div>

      <Card className="mt-4">
        <CardHeader
          title={profit ? "Net sales and gross profit" : "Net sales"}
          description={report.granularity === "hour" ? `By hour, ${settings.timezone}` : `By day, ${settings.timezone}. Gross profit is net sales minus food cost. Expenses are in the cards above.`}
        />
        <SalesChart data={report.series} showProfit={!!profit} firstColumn={report.granularity === "hour" ? "Hour" : "Date"} />
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Payment methods" description="Money collected, including tax and tips" />
          <BarList rows={report.payments.map((p) => ({ name: enumLabel(p.name), amount: p.amount, sub: `${p.count}×` }))} format={fmt.money} empty="No payments" />
        </Card>
        <Card>
          <CardHeader title="Categories" description="Net sales" />
          <BarList rows={report.categories.map((c) => ({ name: c.name, amount: c.amount, sub: `${c.count} sold` }))} format={fmt.money} empty="No sales" />
        </Card>
        <Card>
          <CardHeader title="Staff" description="Net sales rung up" />
          <BarList rows={report.staff.map((s) => ({ name: s.name, amount: s.amount, sub: `${s.count} orders` }))} format={fmt.money} empty="No sales" />
        </Card>
        <Card>
          <CardHeader title="Order types" description="Net sales" />
          <BarList rows={report.orderTypes.map((o) => ({ name: enumLabel(o.name), amount: o.amount, sub: `${o.count} orders` }))} format={fmt.money} empty="No sales" />
        </Card>
        {profit ? (
          <Card className="lg:col-span-2">
            <CardHeader title="Expenses by category" />
            <BarList rows={report.expensesByCategory.map((e) => ({ name: enumLabel(e.name), amount: e.amount }))} format={fmt.money} empty="No expenses in this period" />
          </Card>
        ) : null}
      </div>

      <div className="mt-4">
        <h2 className="mb-3 text-[15px] font-semibold tracking-tight">Item performance</h2>
        {report.topItems.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong py-8 text-center text-sm text-muted">No sales in this period.</p>
        ) : (
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>Item</th>
                <th className={`${th} text-right`}>Sold</th>
                <th className={`${th} text-right`}>Net revenue</th>
                {profit ? (
                  <>
                    <th className={`${th} text-right`}>Food cost</th>
                    <th className={`${th} text-right`}>Margin</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {report.topItems.slice(0, 25).map((i) => (
                <tr key={i.name} className={tbodyRow}>
                  <td className={`${td} font-medium`}>{i.name}</td>
                  <td className={`${td} num text-right`}>{i.qty}</td>
                  <td className={`${td} num text-right`}>{fmt.money(i.revenue)}</td>
                  {profit ? (
                    <>
                      <td className={`${td} num text-right text-muted`}>{fmt.money(i.cogs)}</td>
                      <td className={cn(td, "num text-right", i.margin < 0.6 ? "text-warn" : "text-good")}>{fmt.percent(i.margin)}</td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </div>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5">
      <p className="text-[12px] text-muted">{label}</p>
      <p className={cn("num mt-0.5 text-[15px] font-semibold", tone === "bad" && "text-bad")}>{value}</p>
    </div>
  );
}
