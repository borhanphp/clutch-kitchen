"use client";

import { useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { BarChart3, Table2 } from "lucide-react";
import { useApp } from "@/components/app-context";
import { cn } from "@/lib/format";
import { useT } from "@/components/i18n-provider";

type Point = { key: string; label: string; netSales: number; grossProfit: number; orders: number };

const SERIES = {
  netSales: { label: "Net sales", color: "var(--color-chart-1)" },
  grossProfit: { label: "Gross profit", color: "var(--color-chart-2)" },
} as const;

function compact(n: number, locale: string) {
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function SalesChart({
  data,
  showProfit,
  height = 280,
  firstColumn = "Date",
}: {
  data: Point[];
  showProfit: boolean;
  height?: number;
  firstColumn?: string;
}) {
  const { fmt, settings } = useApp();
  const t = useT();
  const seriesLabel = (k: keyof typeof SERIES) => t(SERIES[k].label);
  const [view, setView] = useState<"chart" | "table">("chart");
  const keys = showProfit ? (["netSales", "grossProfit"] as const) : (["netSales"] as const);

  const Tip = ({ active, payload, label }: TooltipContentProps<number, string>) => {
    if (!active || !payload?.length) return null;
    const point = payload[0].payload as Point;
    return (
      <div className="min-w-40 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] shadow-pop">
        <p className="mb-1.5 font-medium text-ink">{label}</p>
        {keys.map((k) => (
          <div key={k} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted">
              <span className="size-2 rounded-full" style={{ background: SERIES[k].color }} />
              {seriesLabel(k)}
            </span>
            <span className="num text-ink">{fmt.money(point[k])}</span>
          </div>
        ))}
        <div className="mt-1 flex justify-between gap-4 border-t border-line pt-1 text-muted">
          <span>{t("Orders")}</span>
          <span className="num text-ink">{point.orders}</span>
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        {keys.length > 1 ? (
          <ul className="flex gap-4 text-[12.5px] text-ink-2" aria-label={t("Legend")}>
            {keys.map((k) => (
              <li key={k} className="flex items-center gap-1.5">
                <span
                  className={cn("inline-block", k === "netSales" ? "h-2.5 w-2.5 rounded-sm" : "h-0.5 w-3.5 rounded")}
                  style={{ background: SERIES[k].color }}
                />
                {seriesLabel(k)}
              </li>
            ))}
          </ul>
        ) : (
          <span />
        )}
        <div className="inline-flex rounded-md border border-line p-0.5">
          {(["chart", "table"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              aria-label={v === "chart" ? t("Chart view") : t("Table view")}
              className={cn(
                "rounded px-1.5 py-1",
                view === v ? "bg-sunken text-ink" : "text-faint hover:text-ink",
              )}
            >
              {v === "chart" ? <BarChart3 className="size-3.5" /> : <Table2 className="size-3.5" />}
            </button>
          ))}
        </div>
      </div>

      {view === "chart" ? (
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--color-chart-grid)" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={{ stroke: "var(--color-line-strong)" }}
                tick={{ fontSize: 11.5, fill: "var(--color-muted)" }}
                interval="preserveStartEnd"
                minTickGap={12}
              />
              <YAxis
                width={48}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11.5, fill: "var(--color-muted)" }}
                tickFormatter={(v: number) => compact(v, settings.locale)}
              />
              <Tooltip
                content={(props) => <Tip {...(props as TooltipContentProps<number, string>)} />}
                cursor={{ fill: "var(--color-sunken)", opacity: 0.7 }}
              />
              <Bar
                dataKey="netSales"
                fill={SERIES.netSales.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
                isAnimationActive={false}
              />
              {showProfit ? (
                <Line
                  dataKey="grossProfit"
                  stroke={SERIES.grossProfit.color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  dot={false}
                  activeDot={{ r: 4, stroke: "var(--color-surface)", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              ) : null}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="overflow-auto rounded-lg border border-line" style={{ maxHeight: height }}>
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-sunken text-left text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">{t(firstColumn)}</th>
                <th className="px-3 py-2 text-right font-medium">{t("Orders")}</th>
                {keys.map((k) => (
                  <th key={k} className="px-3 py-2 text-right font-medium">
                    {seriesLabel(k)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.key} className="border-t border-line/70">
                  <td className="px-3 py-1.5">{p.label}</td>
                  <td className="num px-3 py-1.5 text-right">{p.orders}</td>
                  {keys.map((k) => (
                    <td key={k} className="num px-3 py-1.5 text-right">
                      {fmt.money(p[k])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
