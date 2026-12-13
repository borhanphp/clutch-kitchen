import { AlertTriangle, Boxes, Download } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { RangeInputError, resolveRange, type ResolvedRange } from "@/lib/dates";
import { getReport } from "@/lib/reports";
import { cn, enumLabel, makeFormatter } from "@/lib/format";
import {
  BarList,
  ButtonLink,
  buttonClass,
  Card,
  CardHeader,
  PageHeader,
  Stat,
  TableWrap,
  tbodyRow,
  td,
  th,
  theadRow,
} from "@/components/ui";
import { SalesChart } from "@/components/sales-chart";
import { RangePicker } from "@/components/range-picker";
import { getT, titled } from "@/lib/i18n-server";
import { branchView } from "@/lib/branch";
import { BranchFilter } from "@/components/branch-filter";

export const generateMetadata = titled("Reports");


export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string; branch?: string }>;
}) {
  const session = await requireCapability("reports:today");
  const full = can(session.user.role, "reports:full");
  const sp = await searchParams;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();

  let range: ResolvedRange;
  let rangeError: string | null = null;
  try {
    range = full ? resolveRange(sp.period ?? "week", sp.from, sp.to, settings.timezone) : resolveRange("today", null, null, settings.timezone);
  } catch (e) {
    if (!(e instanceof RangeInputError)) throw e;
    rangeError = e.message;
    range = resolveRange("week", null, null, settings.timezone);
  }

  // Cashiers see their working branch only; managers and owners can pick one or all.
  const view = await branchView(full ? sp.branch : null);
  const report = await getReport(range, settings.timezone, { includeProfit: full, where: view.where });
  const { sales, profit } = report;
  const keep = view.canAll ? { branch: view.selected } : undefined;
  const exportQs = new URLSearchParams({ period: range.period, ...(range.period === "custom" ? { from: range.fromYmd, to: range.toYmd } : {}), ...keep });
  const branchName = view.selected === "all" ? t("All branches") : view.branches.find((b) => b.id === view.selected)?.name;
  const rangeLabel = range.fromYmd === range.toYmd ? fmt.calendarDate(range.fromYmd) : `${fmt.calendarDate(range.fromYmd)} – ${fmt.calendarDate(range.toYmd)}`;

  return (
    <div>
      <PageHeader
        eyebrow={view.canAll && branchName ? `${branchName} · ${rangeLabel}` : rangeLabel}
        title={t("Sales & profit")}
        description={full ? t("Net sales exclude tax and tips, after discounts and refunds. Voided orders are excluded.") : t("Today's sales. Profit figures are visible to managers.")}
        actions={
          full ? (
            <>
            <ButtonLink href={`/reports/stock?${exportQs}`} icon={Boxes}>
              {t("Stock report")}
            </ButtonLink>
            <details className="relative">
              <summary className={cn(buttonClass("secondary"), "cursor-pointer list-none")}>
                <Download className="size-4" aria-hidden /> {t("Export CSV")}
              </summary>
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-line bg-surface p-1 shadow-pop">
                {[
                  ["summary", "P&L summary"],
                  ["daily", "Daily breakdown"],
                  ["items", "Item sales & margins"],
                  ["orders", "All orders"],
                  ["stock", "Stock movement"],
                ].map(([type, label]) => (
                  <a key={type} href={`/api/reports/export?type=${type}&${exportQs}`} className="block rounded-lg px-3 py-2 text-sm hover:bg-sunken">
                    {t(label)}
                  </a>
                ))}
              </div>
            </details>
            </>
          ) : null
        }
      />

      {full ? (
        <RangePicker
          basePath="/reports"
          range={range}
          t={t}
          keep={keep}
          extra={view.canAll ? <BranchFilter branches={view.branches} selected={view.selected} /> : null}
        />
      ) : null}

      {rangeError ? (
        <p className="mb-4 flex items-center gap-2 rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">
          <AlertTriangle className="size-4" aria-hidden /> {t(rangeError)}. {t("Showing this week instead.")}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat emphasis label={t("Net sales")} value={fmt.money(sales.netSales)} sub={
            sales.refunds
              ? t("{gross} gross − {disc} discounts − {refunds} refunds", { gross: fmt.money(sales.grossSales), disc: fmt.money(sales.discounts), refunds: fmt.money(sales.refunds) })
              : sales.discounts
                ? t("{gross} gross − {disc} discounts", { gross: fmt.money(sales.grossSales), disc: fmt.money(sales.discounts) })
                : t(sales.orderCount === 1 ? "{n} order" : "{n} orders", { n: sales.orderCount })
          } />
        {profit ? (
          <>
            <Stat label={t("Gross profit")} value={fmt.money(profit.grossProfit)} sub={t("{pct} margin · COGS {cogs}", { pct: fmt.percent(profit.grossMargin), cogs: fmt.money(profit.cogs) })} />
            <Stat label={t("Expenses & waste")} value={fmt.money(profit.expenses + profit.waste)} sub={t("{exp} expenses · {waste} waste", { exp: fmt.money(profit.expenses), waste: fmt.money(profit.waste) })} />
            <Stat
              label={t("Net profit")}
              value={fmt.money(profit.netProfit)}
              sub={
                <span className={profit.netProfit < 0 ? "font-medium text-bad" : "text-good"}>
                  {sales.netSales > 0 ? t("{pct} of net sales", { pct: fmt.percent(profit.netProfit / sales.netSales) }) : t("No sales yet")}
                </span>
              }
            />
          </>
        ) : (
          <>
            <Stat label={t("Orders")} value={String(sales.orderCount)} />
            <Stat label={t("Average ticket")} value={fmt.money(sales.avgTicket)} />
            <Stat label={t("Tips")} value={fmt.money(sales.tips)} />
          </>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Mini label={t("Orders")} value={String(sales.orderCount)} />
        <Mini label={t("Average ticket")} value={fmt.money(sales.avgTicket)} />
        <Mini label={t("Tax collected")} value={fmt.money(sales.tax)} />
        <Mini label={t("Tips")} value={fmt.money(sales.tips)} />
        <Mini label={t("Voids")} value={report.voids.count ? `${report.voids.count} · ${fmt.money(report.voids.amount)}` : "0"} tone={report.voids.count ? "bad" : undefined} />
        <Mini label={t("Refunds")} value={sales.refundCount ? `${sales.refundCount} · ${fmt.money(sales.refundsPaid)}` : "0"} tone={sales.refundCount ? "bad" : undefined} />
      </div>

      <Card className="mt-4">
        <CardHeader
          title={profit ? t("Net sales and gross profit") : t("Net sales")}
          description={report.granularity === "hour" ? t("By hour, {tz}", { tz: settings.timezone }) : t("By day, {tz}. Gross profit is net sales minus food cost. Expenses are in the cards above.", { tz: settings.timezone })}
        />
        <SalesChart data={report.series} showProfit={!!profit} firstColumn={report.granularity === "hour" ? "Hour" : "Date"} />
      </Card>

      {view.selected === "all" && report.branches.length > 0 ? (
        <div className="mt-4">
          <h2 className="mb-3 text-[15px] font-semibold tracking-tight">{t("Branch comparison")}</h2>
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>{t("Branch")}</th>
                <th className={`${th} text-right`}>{t("Orders")}</th>
                <th className={`${th} text-right`}>{t("Net sales")}</th>
                <th className={`${th} text-right`}>{t("Average ticket")}</th>
                {profit ? <th className={`${th} text-right`}>{t("Gross profit")}</th> : null}
              </tr>
            </thead>
            <tbody>
              {report.branches.map((b) => (
                <tr key={b.name} className={tbodyRow}>
                  <td className={`${td} font-medium`}>{b.name}</td>
                  <td className={`${td} num text-right`}>{b.orders}</td>
                  <td className={`${td} num text-right`}>{fmt.money(b.netSales)}</td>
                  <td className={`${td} num text-right`}>{fmt.money(b.avgTicket)}</td>
                  {profit ? <td className={`${td} num text-right`}>{fmt.money(b.grossProfit)}</td> : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {report.sources.some((s) => s.name === "STOREFRONT") ? (
          <Card>
            <CardHeader title={t("Sales channels")} description={t("Net sales")} />
            <BarList rows={report.sources.map((s) => ({ name: s.name === "STOREFRONT" ? t("Online") : t("In store"), amount: s.amount, sub: t(s.count === 1 ? "{n} order" : "{n} orders", { n: s.count }) }))} format={fmt.money} empty={t("No sales")} />
          </Card>
        ) : null}
        <Card>
          <CardHeader title={t("Payment methods")} description={t("Money collected, including tax and tips")} />
          <BarList rows={report.payments.map((p) => ({ name: t(enumLabel(p.name)), amount: p.amount, sub: `${p.count}×` }))} format={fmt.money} empty={t("No payments")} />
        </Card>
        <Card>
          <CardHeader title={t("Categories")} description={t("Net sales")} />
          <BarList rows={report.categories.map((c) => ({ name: c.name, amount: c.amount, sub: t("{n} sold", { n: c.count }) }))} format={fmt.money} empty={t("No sales")} />
        </Card>
        <Card>
          <CardHeader title={t("Staff")} description={t("Net sales rung up")} />
          <BarList rows={report.staff.map((s) => ({ name: s.name, amount: s.amount, sub: t(s.count === 1 ? "{n} order" : "{n} orders", { n: s.count }) }))} format={fmt.money} empty={t("No sales")} />
        </Card>
        <Card>
          <CardHeader title={t("Order types")} description={t("Net sales")} />
          <BarList rows={report.orderTypes.map((o) => ({ name: t(enumLabel(o.name)), amount: o.amount, sub: t(o.count === 1 ? "{n} order" : "{n} orders", { n: o.count }) }))} format={fmt.money} empty={t("No sales")} />
        </Card>
        {profit ? (
          <Card className="lg:col-span-2">
            <CardHeader title={t("Expenses by category")} />
            <BarList rows={report.expensesByCategory.map((e) => ({ name: t(enumLabel(e.name)), amount: e.amount }))} format={fmt.money} empty={t("No expenses in this period")} />
          </Card>
        ) : null}
      </div>

      <div className="mt-4">
        <h2 className="mb-3 text-[15px] font-semibold tracking-tight">{t("Item performance")}</h2>
        {report.topItems.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong py-8 text-center text-sm text-muted">{t("No sales in this period.")}</p>
        ) : (
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>{t("Item")}</th>
                <th className={`${th} text-right`}>{t("Sold")}</th>
                <th className={`${th} text-right`}>{t("Net revenue")}</th>
                {profit ? (
                  <>
                    <th className={`${th} text-right`}>{t("Food cost")}</th>
                    <th className={`${th} text-right`}>{t("Margin")}</th>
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
