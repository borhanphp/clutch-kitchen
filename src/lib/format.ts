export type LocaleSettings = {
  currency: string;
  locale: string;
  timezone: string;
};

const toNum = (v: number | string | null | undefined) => {
  const n = typeof v === "string" ? Number(v) : (v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export function makeFormatter({ currency, locale, timezone }: LocaleSettings) {
  const money = new Intl.NumberFormat(locale, { style: "currency", currency });
  const dt = (opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: timezone, ...opts });
  const dateTimeFmt = dt({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const dateFmt = dt({ year: "numeric", month: "short", day: "numeric" });
  const timeFmt = dt({ hour: "numeric", minute: "2-digit" });

  return {
    money: (v: number | string | null | undefined) => money.format(toNum(v)),
    number: (v: number | string | null | undefined, digits = 2) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(toNum(v)),
    percent: (v: number, digits = 1) =>
      new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: digits }).format(
        Number.isFinite(v) ? v : 0,
      ),
    dateTime: (v: Date | string) => dateTimeFmt.format(new Date(v)),
    date: (v: Date | string) => dateFmt.format(new Date(v)),
    time: (v: Date | string) => timeFmt.format(new Date(v)),
    // Date-only columns are UTC midnight; format them without a zone shift.
    calendarDate: (ymd: string) =>
      new Intl.DateTimeFormat(locale, {
        timeZone: "UTC",
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(new Date(`${ymd.slice(0, 10)}T00:00:00Z`)),
    currencySymbol:
      money.formatToParts(0).find((p) => p.type === "currency")?.value ?? currency,
  };
}

export type Formatter = ReturnType<typeof makeFormatter>;

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function enumLabel(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

/** "1 item", "3 items": a count with the right English noun (audit summaries and other stored text). */
export function countOf(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}
