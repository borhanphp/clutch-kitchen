import { describe, expect, it } from "vitest";
import { isYmd, RangeInputError, resolveRange, ymdInZone } from "./dates";

const NOW = new Date("2026-11-29T02:30:00Z");

describe("resolveRange", () => {
  it("uses the restaurant's zone for 'today'", () => {
    // 02:30 UTC is 08:30 on Nov 29 in Dhaka but 21:30 on Nov 28 in New York.
    const dhaka = resolveRange("today", null, null, "Asia/Dhaka", NOW);
    expect(dhaka.fromYmd).toBe("2026-11-29");
    expect(dhaka.start.toISOString()).toBe("2026-11-28T18:00:00.000Z");

    const ny = resolveRange("today", null, null, "America/New_York", NOW);
    expect(ny.fromYmd).toBe("2026-11-28");
    expect(ny.start.toISOString()).toBe("2026-11-28T05:00:00.000Z");
  });

  it("builds custom ranges in the zone and lists each day", () => {
    const r = resolveRange("custom", "2026-11-01", "2026-11-03", "Asia/Dhaka", NOW);
    expect(r.days).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
    expect(r.start.toISOString()).toBe("2026-10-31T18:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-11-03T17:59:59.999Z");
  });

  it("handles DST transitions", () => {
    const r = resolveRange("custom", "2026-03-08", "2026-03-08", "America/New_York", NOW);
    expect(r.start.toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-03-09T03:59:59.999Z");
  });

  it("rejects invalid, reversed and oversized custom ranges", () => {
    expect(() => resolveRange("custom", "nope", "2026-11-03", "UTC", NOW)).toThrow(RangeInputError);
    expect(() => resolveRange("custom", "2026-11-05", "2026-11-03", "UTC", NOW)).toThrow(RangeInputError);
    expect(() => resolveRange("custom", "2024-01-01", "2026-11-03", "UTC", NOW)).toThrow(RangeInputError);
  });

  it("falls back to today for unknown periods", () => {
    expect(resolveRange("bogus", null, null, "UTC", NOW).period).toBe("today");
  });
});

describe("date helpers", () => {
  it("validates calendar dates strictly", () => {
    expect(isYmd("2026-02-28")).toBe(true);
    expect(isYmd("2026-02-30")).toBe(false);
    expect(isYmd("2026-2-3")).toBe(false);
  });

  it("formats an instant as a local calendar date", () => {
    expect(ymdInZone(NOW, "Asia/Dhaka")).toBe("2026-11-29");
    expect(ymdInZone(NOW, "America/Los_Angeles")).toBe("2026-11-28");
  });
});
