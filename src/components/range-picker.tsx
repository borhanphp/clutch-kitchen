import { ArrowRight, CalendarRange } from "lucide-react";
import { Button, Segmented } from "@/components/ui";
import { cn } from "@/lib/format";
import type { ResolvedRange } from "@/lib/dates";
import type { T } from "@/lib/i18n";

const PERIODS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "last30", label: "Last 30 days" },
];

// Preset periods plus a custom from/to form; submits as query params to `basePath`.
// `keep` carries other filters (the branch) through period changes; `extra` sits beside the form.
export function RangePicker({
  basePath,
  range,
  t,
  keep = {},
  extra,
}: {
  basePath: string;
  range: ResolvedRange;
  t: T;
  keep?: Record<string, string>;
  extra?: React.ReactNode;
}) {
  const kept = new URLSearchParams(keep).toString();
  return (
    <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
      <div className="overflow-x-auto">
        <Segmented active={range.period} items={PERIODS.map((p) => ({ ...p, label: t(p.label), href: `${basePath}?period=${p.id}${kept ? `&${kept}` : ""}` }))} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
      {extra}
      <form action={basePath} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="period" value="custom" />
        {Object.entries(keep).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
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
            aria-label={t("From date")}
            defaultValue={range.fromYmd}
            max={range.toYmd}
            className="num h-full w-33 bg-transparent px-2 text-[13px] text-ink outline-none"
          />
          <ArrowRight className="size-3.5 shrink-0 text-faint" aria-hidden />
          <input
            type="date"
            name="to"
            required
            aria-label={t("To date")}
            defaultValue={range.toYmd}
            className="num h-full w-33 bg-transparent px-2 text-[13px] text-ink outline-none"
          />
        </div>
        <Button type="submit" variant={range.period === "custom" ? "primary" : "secondary"}>
          {t("Apply range")}
        </Button>
      </form>
      </div>
    </div>
  );
}
