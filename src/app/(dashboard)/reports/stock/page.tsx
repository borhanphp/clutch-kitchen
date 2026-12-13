import { AlertTriangle, BarChart3, Download } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { RangeInputError, resolveRange, type ResolvedRange } from "@/lib/dates";
import { getStockReport } from "@/lib/stock-report";
import { cn, makeFormatter } from "@/lib/format";
import { Badge, ButtonLink, PageHeader, Stat, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { RangePicker } from "@/components/range-picker";
import { getT, titled } from "@/lib/i18n-server";
import { branchView } from "@/lib/branch";
import { BranchFilter } from "@/components/branch-filter";

export const generateMetadata = titled("Stock report");

export default async function StockReportPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string; branch?: string }>;
}) {
  await requireCapability("reports:full");
  const sp = await searchParams;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();

  let range: ResolvedRange;
  let rangeError: string | null = null;
  try {
    range = resolveRange(sp.period ?? "today", sp.from, sp.to, settings.timezone);
  } catch (e) {
    if (!(e instanceof RangeInputError)) throw e;
    rangeError = e.message;
    range = resolveRange("today", null, null, settings.timezone);
  }

  // Stock is per branch, so there is no "all branches" view here.
  const view = await branchView(sp.branch === "all" ? null : sp.branch);
  const report = await getStockReport(range, view.selected);
  const keep = view.canAll ? { branch: view.selected } : undefined;
  const posMode = settings.stockDeductionMode === "POS";
  const qs = new URLSearchParams({ period: range.period, ...(range.period === "custom" ? { from: range.fromYmd, to: range.toYmd } : {}), ...keep });
  const rangeLabel = range.fromYmd === range.toYmd ? fmt.calendarDate(range.fromYmd) : `${fmt.calendarDate(range.fromYmd)} – ${fmt.calendarDate(range.toYmd)}`;
  const qty = (n: number) => fmt.number(n, 3);
  const cell = (n: number, sign: "+" | "−") =>
    n === 0 ? <span className="text-faint">–</span> : `${sign}${qty(Math.abs(n))}`;

  return (
    <div>
      <PageHeader
        eyebrow={rangeLabel}
        title={t("Stock report")}
        description={t("Opening + purchased − used − waste ± prep ± adjustments ± count variance = closing. Quantities are in each item's own unit.")}
        actions={
          <>
            <ButtonLink href={`/reports?${qs}`} icon={BarChart3}>
              {t("Sales & profit")}
            </ButtonLink>
            <ButtonLink href={`/api/reports/export?type=stock&${qs}`} icon={Download}>
              {t("Export CSV")}
            </ButtonLink>
          </>
        }
      />

      <RangePicker
        basePath="/reports/stock"
        range={range}
        t={t}
        keep={keep}
        extra={view.canAll ? <BranchFilter branches={view.branches} selected={view.selected} allowAll={false} /> : null}
      />

      {rangeError ? (
        <p className="mb-4 flex items-center gap-2 rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">
          <AlertTriangle className="size-4" aria-hidden /> {t(rangeError)}. {t("Showing today instead.")}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat emphasis label={t("Stock value at close")} value={fmt.money(report.totals.closingValue)} sub={report.totals.lowCount ? t(report.totals.lowCount === 1 ? "{n} item at or below reorder level" : "{n} items at or below reorder level", { n: report.totals.lowCount }) : t("Nothing below reorder level")} />
        <Stat label={t("Purchased")} value={fmt.money(report.totals.purchasedValue)} sub={t("At current unit cost")} />
        <Stat label={t("Used (POS + manual)")} value={fmt.money(report.totals.usedValue)} sub={t("At current unit cost")} />
        <Stat label={t("Waste")} value={fmt.money(report.totals.wasteValue)} sub={t("At current unit cost")} />
        <Stat
          label={t("Count variance")}
          value={`${report.totals.countVarianceValue > 0 ? "+" : ""}${fmt.money(report.totals.countVarianceValue)}`}
          sub={report.totals.countVarianceValue < 0 ? t("Missing at stock counts, unexplained") : t("From stock counts in this period")}
        />
      </div>

      <p className="mt-4 text-[13px] text-muted">
        {posMode
          ? t("Stock is deducted automatically on each POS sale. Manual usage is for items not sold through the POS.")
          : t("Manual counting is on: POS sales do not deduct stock, only manual usage entries do.")}
      </p>

      <div className="mt-3">
        {report.rows.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong py-8 text-center text-sm text-muted">{t("No stock items yet.")}</p>
        ) : (
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>{t("Item")}</th>
                <th className={`${th} text-right`}>{t("Opening")}</th>
                <th className={`${th} text-right`}>{t("Purchased")}</th>
                <th className={`${th} text-right`}>{t("POS sales")}</th>
                <th className={`${th} text-right`}>{t("Manual usage")}</th>
                <th className={`${th} text-right`}>{t("Void returns")}</th>
                <th className={`${th} text-right`}>{t("Waste")}</th>
                <th className={`${th} text-right`}>{t("Prep")}</th>
                <th className={`${th} text-right`}>{t("Transfers")}</th>
                <th className={`${th} text-right`}>{t("Adjusted")}</th>
                <th className={`${th} text-right`}>{t("Count variance")}</th>
                <th className={`${th} text-right`}>{t("Closing")}</th>
                <th className={`${th} text-right`}>{t("Value")}</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => {
                const low = !r.archived && r.closing <= r.reorderLevel;
                return (
                  <tr key={r.id} className={tbodyRow}>
                    <td className={td}>
                      <p className="font-medium">{r.name}</p>
                      <p className="text-[12px] text-muted">
                        {r.unit}
                        {r.archived ? ` · ${t("archived")}` : ""}
                      </p>
                    </td>
                    <td className={`${td} num text-right`}>{qty(r.opening)}</td>
                    <td className={`${td} num text-right text-good`}>{cell(r.purchased, "+")}</td>
                    <td className={`${td} num text-right`}>{cell(r.posUsed, "−")}</td>
                    <td className={`${td} num text-right`}>{cell(r.manualUsed, "−")}</td>
                    <td className={`${td} num text-right`}>{cell(r.voidReturned, "+")}</td>
                    <td className={`${td} num text-right text-bad`}>{cell(r.wasted, "−")}</td>
                    <td className={`${td} num text-right`}>{cell(r.prep, r.prep > 0 ? "+" : "−")}</td>
                    <td className={`${td} num text-right`}>{cell(r.transferred, r.transferred > 0 ? "+" : "−")}</td>
                    <td className={`${td} num text-right`}>{cell(r.adjusted, r.adjusted > 0 ? "+" : "−")}</td>
                    <td className={cn(td, "num text-right", r.countVariance < 0 && "text-bad")}>
                      {cell(r.countVariance, r.countVariance > 0 ? "+" : "−")}
                    </td>
                    <td className={cn(td, "num whitespace-nowrap text-right font-semibold", r.closing < 0 && "text-bad")}>
                      {qty(r.closing)} <span className="font-normal text-muted">{r.unit}</span>
                      {low ? (
                        <Badge tone={r.closing <= 0 ? "bad" : "warn"} className="ml-2">
                          {r.closing <= 0 ? t("Out") : t("Low")}
                        </Badge>
                      ) : null}
                    </td>
                    <td className={`${td} num text-right text-muted`}>{fmt.money(r.closingValue)}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </div>

      <div className="mt-6">
        <h2 className="mb-1 text-[15px] font-semibold tracking-tight">{t("Menu items that used stock")}</h2>
        <p className="mb-3 text-[13px] text-muted">{posMode ? t("Menu items with a recipe: quantity sold on the POS and quantity entered on Manual usage.") : t("Menu items with a recipe. Only manual usage deducts stock; POS sales are shown for comparison.")}</p>
        {report.menuItems.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong py-8 text-center text-sm text-muted">{t("Nothing used in this period.")}</p>
        ) : (
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>{t("Menu item")}</th>
                <th className={`${th} text-right`}>{t("Sold on POS")}</th>
                <th className={`${th} text-right`}>{t("Entered manually")}</th>
                {posMode ? <th className={`${th} text-right`}>{t("Total")}</th> : null}
              </tr>
            </thead>
            <tbody>
              {report.menuItems.map((p, i) => (
                <tr key={`${p.name}-${i}`} className={tbodyRow}>
                  <td className={`${td} font-medium`}>{p.name}</td>
                  <td className={cn(td, "num text-right", !posMode && "text-muted")}>{p.pos}</td>
                  <td className={`${td} num text-right`}>{p.manual}</td>
                  {posMode ? <td className={`${td} num text-right font-semibold`}>{p.pos + p.manual}</td> : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </div>
    </div>
  );
}
