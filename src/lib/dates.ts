import { tz } from "@date-fns/tz";
import {
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
} from "date-fns";

export const PERIODS = ["today", "yesterday", "week", "month", "last30", "custom"] as const;
export type Period = (typeof PERIODS)[number];

export const MAX_RANGE_DAYS = 366;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export class RangeInputError extends Error {}

export function isValidTimeZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function ymdInZone(date: Date, zone: string) {
  return format(date, "yyyy-MM-dd", { in: tz(zone) });
}

export function todayYmd(zone: string) {
  return ymdInZone(new Date(), zone);
}

// @db.Date columns are stored as UTC midnight of the calendar date.
export function ymdToDateColumn(ymd: string) {
  return new Date(`${ymd}T00:00:00.000Z`);
}

export function isYmd(value: string | null | undefined): value is string {
  if (!value || !YMD.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export type ResolvedRange = {
  period: Period;
  start: Date;
  end: Date;
  fromYmd: string;
  toYmd: string;
  days: string[];
};

export function resolveRange(
  rawPeriod: string | null | undefined,
  from: string | null | undefined,
  to: string | null | undefined,
  zone: string,
  now: Date = new Date(),
): ResolvedRange {
  const ctx = { in: tz(zone) };
  const period: Period = (PERIODS as readonly string[]).includes(rawPeriod ?? "")
    ? (rawPeriod as Period)
    : "today";

  let start: Date;
  let end: Date;
  switch (period) {
    case "yesterday": {
      const y = subDays(now, 1, ctx);
      start = startOfDay(y, ctx);
      end = endOfDay(y, ctx);
      break;
    }
    case "week":
      start = startOfWeek(now, { ...ctx, weekStartsOn: 1 });
      end = endOfWeek(now, { ...ctx, weekStartsOn: 1 });
      break;
    case "month":
      start = startOfMonth(now, ctx);
      end = endOfMonth(now, ctx);
      break;
    case "last30":
      start = startOfDay(subDays(now, 29, ctx), ctx);
      end = endOfDay(now, ctx);
      break;
    case "custom": {
      if (!isYmd(from) || !isYmd(to)) {
        throw new RangeInputError("Pick a valid start and end date");
      }
      if (from > to) throw new RangeInputError("Start date must be on or before end date");
      start = startOfDay(ymdNoon(from, zone), ctx);
      end = endOfDay(ymdNoon(to, zone), ctx);
      if (differenceInCalendarDays(end, start, ctx) + 1 > MAX_RANGE_DAYS) {
        throw new RangeInputError(`Ranges are limited to ${MAX_RANGE_DAYS} days`);
      }
      break;
    }
    default:
      start = startOfDay(now, ctx);
      end = endOfDay(now, ctx);
  }

  const days = eachDayOfInterval({ start, end }, ctx).map((d) => format(d, "yyyy-MM-dd", ctx));
  return {
    period,
    start: new Date(start.getTime()),
    end: new Date(end.getTime()),
    fromYmd: days[0],
    toYmd: days[days.length - 1],
    days,
  };
}

// Noon avoids DST edge cases when anchoring a calendar date in a zone.
function ymdNoon(ymd: string, zone: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  const utcNoon = new Date(Date.UTC(y, m - 1, d, 12));
  const offsetMin = zoneOffsetMinutes(utcNoon, zone);
  return new Date(utcNoon.getTime() - offsetMin * 60_000);
}

function zoneOffsetMinutes(date: Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((asUtc - date.getTime()) / 60_000);
}

export function hourInZone(date: Date, zone: string) {
  return Number(format(date, "H", { in: tz(zone) }));
}

export function labelForDay(ymd: string, many: boolean) {
  const d = new Date(`${ymd}T12:00:00Z`);
  return format(d, many ? "MMM d" : "EEE d", { in: tz("UTC") });
}
