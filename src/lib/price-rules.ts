// Time-based prices (happy hour, lunch deals), shared by the server and the POS screen.
// Everything runs on the restaurant's clock, in its own time zone.

export type PriceRuleDef = {
  id: string;
  name: string;
  days: number[]; // 0 = Sunday … 6 = Saturday
  start: string; // "HH:MM"
  end: string; // before start: runs past midnight; equal: all day
  startsOn: string | null; // YYYY-MM-DD, inclusive
  endsOn: string | null;
  type: "PERCENT" | "FIXED_PRICE";
  percentOff: number;
  allItems: boolean;
  categoryIds: string[];
  // PERCENT: the items it covers (price null). FIXED_PRICE: each item's special price.
  items: { menuItemId: string; price: number | null }[];
};

export type Clock = { ymd: string; weekday: number; minutes: number };
export type Priced = { price: number; special: { id: string; name: string } | null };

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The date, weekday and minute of the day in a time zone. */
export function clockIn(timeZone: string, at: Date = new Date()): Clock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    ymd: `${get("year")}-${get("month")}-${get("day")}`,
    weekday: WEEKDAYS.indexOf(get("weekday")),
    minutes: (Number(get("hour")) % 24) * 60 + Number(get("minute")),
  };
}

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

function previousDay(ymd: string) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Whether a special is running at this moment. One that runs past midnight belongs to the day it starts. */
export function ruleActiveAt(rule: PriceRuleDef, clock: Clock) {
  const inDates = (ymd: string) => (!rule.startsOn || ymd >= rule.startsOn) && (!rule.endsOn || ymd <= rule.endsOn);
  const startedOn = (weekday: number, ymd: string) => rule.days.includes(weekday) && inDates(ymd);
  const s = toMinutes(rule.start);
  const e = toMinutes(rule.end);
  if (s === e) return startedOn(clock.weekday, clock.ymd);
  if (s < e) return clock.minutes >= s && clock.minutes < e && startedOn(clock.weekday, clock.ymd);
  if (clock.minutes >= s) return startedOn(clock.weekday, clock.ymd);
  if (clock.minutes < e) return startedOn((clock.weekday + 6) % 7, previousDay(clock.ymd));
  return false;
}

export const activeRules = (rules: PriceRuleDef[], clock: Clock) => rules.filter((r) => ruleActiveAt(r, clock));

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The price of a dish right now: the lowest running special below its regular price, else the regular price. */
export function priceNow(item: { id: string; categoryId: string; price: number }, running: PriceRuleDef[]): Priced {
  let best: Priced = { price: item.price, special: null };
  for (const r of running) {
    let candidate: number | null = null;
    if (r.type === "FIXED_PRICE") {
      const p = r.items.find((i) => i.menuItemId === item.id)?.price;
      if (p != null) candidate = p;
    } else if (r.allItems || r.categoryIds.includes(item.categoryId) || r.items.some((i) => i.menuItemId === item.id)) {
      candidate = round2(item.price * (1 - Math.min(r.percentOff, 100) / 100));
    }
    if (candidate != null && candidate < best.price) best = { price: Math.max(candidate, 0), special: { id: r.id, name: r.name } };
  }
  return best;
}

/** "Sun–Thu", "Every day", "Mon, Wed, Fri" style summary (English day names; callers translate the joiner). */
export function daysLabel(days: number[], names: string[] = WEEKDAYS) {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return null; // every day
  // Collapse a single run (wrapping past Saturday) into a range.
  for (let startAt = 0; startAt < 7; startAt++) {
    const run = Array.from({ length: sorted.length }, (_, i) => (startAt + i) % 7);
    if (sorted.length >= 3 && run.every((d) => sorted.includes(d))) return `${names[run[0]]}–${names[run[run.length - 1]]}`;
  }
  return sorted.map((d) => names[d]).join(", ");
}
