import { describe, expect, it } from "vitest";
import { clockIn, daysLabel, priceNow, ruleActiveAt, type PriceRuleDef } from "./price-rules";

const rule = (over: Partial<PriceRuleDef>): PriceRuleDef => ({
  id: "r",
  name: "Happy hour",
  days: [0, 1, 2, 3, 4],
  start: "16:00",
  end: "19:00",
  startsOn: null,
  endsOn: null,
  type: "PERCENT",
  percentOff: 20,
  allItems: false,
  categoryIds: ["drinks"],
  items: [],
  ...over,
});
// 2026-12-06 is a Sunday.
const at = (ymd: string, weekday: number, hhmm: string) => ({ ymd, weekday, minutes: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) });

describe("specials", () => {
  it("runs on its days between its times (end not included)", () => {
    const r = rule({});
    expect(ruleActiveAt(r, at("2026-12-06", 0, "16:00"))).toBe(true);
    expect(ruleActiveAt(r, at("2026-12-06", 0, "18:59"))).toBe(true);
    expect(ruleActiveAt(r, at("2026-12-06", 0, "19:00"))).toBe(false);
    expect(ruleActiveAt(r, at("2026-12-11", 5, "17:00"))).toBe(false); // Friday not picked
  });

  it("runs past midnight on the night it starts", () => {
    const r = rule({ start: "22:00", end: "02:00", days: [5] }); // Friday night
    expect(ruleActiveAt(r, at("2026-12-11", 5, "23:30"))).toBe(true);
    expect(ruleActiveAt(r, at("2026-12-12", 6, "01:30"))).toBe(true); // Saturday morning, started Friday
    expect(ruleActiveAt(r, at("2026-12-12", 6, "23:30"))).toBe(false);
    expect(ruleActiveAt(r, at("2026-12-11", 5, "01:30"))).toBe(false); // Friday morning belongs to Thursday
  });

  it("runs all day when start equals end, within its dates", () => {
    const r = rule({ start: "00:00", end: "00:00", days: [0, 1, 2, 3, 4, 5, 6], startsOn: "2026-12-10", endsOn: "2026-12-12" });
    expect(ruleActiveAt(r, at("2026-12-09", 3, "12:00"))).toBe(false);
    expect(ruleActiveAt(r, at("2026-12-10", 4, "00:00"))).toBe(true);
    expect(ruleActiveAt(r, at("2026-12-12", 6, "23:59"))).toBe(true);
    expect(ruleActiveAt(r, at("2026-12-13", 0, "00:01"))).toBe(false);
  });

  it("uses the restaurant's time zone", () => {
    // 10:30 UTC is 16:30 in Dhaka (UTC+6).
    const c = clockIn("Asia/Dhaka", new Date("2026-12-06T10:30:00Z"));
    expect(c).toEqual({ ymd: "2026-12-06", weekday: 0, minutes: 16 * 60 + 30 });
    expect(clockIn("UTC", new Date("2026-12-06T23:59:00Z")).minutes).toBe(23 * 60 + 59);
  });

  it("gives the lowest price of the running specials, never raising it", () => {
    const tea = { id: "tea", categoryId: "drinks", price: 100 };
    const pct = rule({ id: "a", name: "Happy hour" });
    const fixed = rule({ id: "b", name: "Tea time", type: "FIXED_PRICE", categoryIds: [], items: [{ menuItemId: "tea", price: 70 }] });
    const dearer = rule({ id: "c", name: "Odd", type: "FIXED_PRICE", categoryIds: [], items: [{ menuItemId: "tea", price: 150 }] });
    expect(priceNow(tea, [pct])).toEqual({ price: 80, special: { id: "a", name: "Happy hour" } });
    expect(priceNow(tea, [pct, fixed]).price).toBe(70);
    expect(priceNow(tea, [dearer])).toEqual({ price: 100, special: null });
    expect(priceNow({ id: "burger", categoryId: "mains", price: 300 }, [pct, fixed]).special).toBeNull();
    expect(priceNow({ id: "burger", categoryId: "mains", price: 300 }, [rule({ allItems: true, percentOff: 10 })]).price).toBe(270);
  });

  it("summarises days", () => {
    expect(daysLabel([0, 1, 2, 3, 4])).toBe("Sun–Thu");
    expect(daysLabel([5, 6, 0])).toBe("Fri–Sun");
    expect(daysLabel([1, 3])).toBe("Mon, Wed");
    expect(daysLabel([0, 1, 2, 3, 4, 5, 6])).toBeNull();
  });
});
