import { AlertTriangle, BarChart3, Download } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { RangeInputError, resolveRange, type ResolvedRange } from "@/lib/dates";
import { getStockReport } from "@/lib/stock-report";
import { cn, makeFormatter } from "@/lib/format";
import { Badge, ButtonLink, PageHeader, Stat, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { RangePicker } from "@/components/range-picker";

export const metadata = { title: "Stock report" };

export default async function StockReportPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  await requireCapability("reports:full");
  const sp = await searchParams;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);

  let range: ResolvedRange;
  let rangeError: string | null = null;
  try {
    range = resolveRange(sp.period ?? "today", sp.from, sp.to, settings.timezone);
  } catch (e) {
    if (!(e instanceof RangeInputError)) throw e;
    rangeError = e.message;
    range = resolveRange("today", null, null, settings.timezone);
  }

  const report = await getStockReport(range);
  const posMode = settings.stockDeductionMode === "POS";
  const qs = new URLSearchParams({ period: range.period, ...(range.period === "custom" ? { from: range.fromYmd, to: range.toYmd } : {}) });
  const rangeLabel = range.fromYmd === range.toYmd ? fmt.calendarDate(range.fromYmd) : `${fmt.calendarDate(range.fromYmd)} – ${fmt.calendarDate(range.toYmd)}`;
  const qty = (n: number) => fmt.number(n, 3);
  const cell = (n: number, sign: "+" | "−") =>
    n === 0 ? <span className="text-faint">–</span> : `${sign}${qty(Math.abs(n))}`;

  return (
    <div>
      <PageHeader
        eyebrow={rangeLabel}
        title="Stock report"
        description="Opening + purchased − used − waste ± adjustments = closing. Quantities are in each item's own unit."
        actions={
          <>
            <ButtonLink href={`/reports?${qs}`} icon={BarChart3}>
              Sales & profit
            </ButtonLink>
            <ButtonLink href={`/api/reports/export?type=stock&${qs}`} icon={Download}>
              Export CSV
            </ButtonLink>
          </>
        }
      />

      <RangePicker basePath="/reports/stock" range={range} />

      {rangeError ? (
        <p className="mb-4 flex items-center gap-2 rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">
          <AlertTriangle className="size-4" aria-hidden /> {rangeError}. Showing today instead.
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat emphasis label="Stock value at close" value={fmt.money(report.totals.closingValue)} sub={report.totals.lowCount ? `${report.totals.lowCount} item(s) at or below reorder level` : "Nothing below reorder level"} />
        <Stat label="Purchased" value={fmt.money(report.totals.purchasedValue)} sub="At current unit cost" />
        <Stat label="Used (POS + manual)" value={fmt.money(report.totals.usedValue)} sub="At current unit cost" />
        <Stat label="Waste" value={fmt.money(report.totals.wasteValue)} sub="At current unit cost" />
      </div>

      <p className="mt-4 text-[13px] text-muted">
        {posMode
          ? "Stock is deducted automatically on each POS sale. Manual usage is for items not sold through the POS."
          : "Manual counting is on: POS sales do not deduct stock, only manual usage entries do."}
      </p>

      <div className="mt-3">
        {report.rows.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong py-8 text-center text-sm text-muted">No stock items yet.</p>
        ) : (
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>Item</th>
                <th className={`${th} text-right`}>Opening</th>
                <th className={`${th} text-right`}>Purchased</th>
                <th className={`${th} text-right`}>POS sales</th>
                <th className={`${th} text-right`}>Manual usage</th>
                <th className={`${th} text-right`}>Void returns</th>
                <th className={`${th} text-right`}>Waste</th>
                <th className={`${th} text-right`}>Adjusted</th>
                <th className={`${th} text-right`}>Closing</th>
                <th className={`${th} text-right`}>Value</th>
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
                        {r.archived ? " · archived" : ""}
                      </p>
                    </td>
                    <td className={`${td} num text-right`}>{qty(r.opening)}</td>
                    <td className={`${td} num text-right text-good`}>{cell(r.purchased, "+")}</td>
                    <td className={`${td} num text-right`}>{cell(r.posUsed, "−")}</td>
                    <td className={`${td} num text-right`}>{cell(r.manualUsed, "−")}</td>
                    <td className={`${td} num text-right`}>{cell(r.voidReturned, "+")}</td>
                    <td className={`${td} num text-right text-bad`}>{cell(r.wasted, "−")}</td>
                    <td className={`${td} num text-right`}>{cell(r.adjusted, r.adjusted > 0 ? "+" : "−")}</td>
                    <td className={cn(td, "num whitespace-nowrap text-right font-semibold", r.closing < 0 && "text-bad")}>
                      {qty(r.closing)} <span className="font-normal text-muted">{r.unit}</span>
                      {low ? (
                        <Badge tone={r.closing <= 0 ? "bad" : "warn"} className="ml-2">
                          {r.closing <= 0 ? "Out" : "Low"}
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
        <h2 className="mb-1 text-[15px] font-semibold tracking-tight">Menu items that used stock</h2>
        <p className="mb-3 text-[13px] text-muted">{posMode ? "Menu items with a recipe: quantity sold on the POS and quantity entered on Manual usage." : "Menu items with a recipe. Only manual usage deducts stock; POS sales are shown for comparison."}</p>
        {report.menuItems.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong py-8 text-center text-sm text-muted">Nothing used in this period.</p>
        ) : (
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>Menu item</th>
                <th className={`${th} text-right`}>Sold on POS</th>
                <th className={`${th} text-right`}>Entered manually</th>
                {posMode ? <th className={`${th} text-right`}>Total</th> : null}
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
