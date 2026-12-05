import { describe, expect, it } from "vitest";
import { dueDateFor, settle } from "./supplier-dues";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const today = d("2026-12-03");
const debts = [
  { purchaseId: "b", date: d("2026-11-20"), dueAt: d("2026-11-27"), reference: null, amount: 300 },
  { purchaseId: "a", date: d("2026-11-01"), dueAt: d("2026-11-08"), reference: null, amount: 500 },
  { purchaseId: "c", date: d("2026-12-01"), dueAt: d("2026-12-08"), reference: null, amount: 200 },
];

describe("settle", () => {
  it("clears the oldest bills first", () => {
    const r = settle(debts, 600, today);
    expect(r.owed).toBe(400);
    expect(r.overdue).toBe(200);
    expect(r.bills.map((b) => [b.purchaseId, b.remaining])).toEqual([
      ["b", 200],
      ["c", 200],
    ]);
  });

  it("keeps overpayment as credit", () => {
    const r = settle(debts, 1100, today);
    expect(r.owed).toBe(0);
    expect(r.credit).toBe(100);
    expect(r.bills).toEqual([]);
  });

  it("handles a supplier with nothing owed", () => {
    expect(settle([], 0, today)).toMatchObject({ owed: 0, overdue: 0, credit: 0 });
  });
});

describe("dueDateFor", () => {
  it("adds the payment terms to the delivery date", () => {
    expect(dueDateFor(new Date("2026-11-30T15:00:00Z"), 7).toISOString().slice(0, 10)).toBe("2026-12-07");
    expect(dueDateFor(new Date("2026-11-30T15:00:00Z"), null).toISOString().slice(0, 10)).toBe("2026-11-30");
    // 1 a.m. in Dhaka is still the previous day in UTC.
    expect(dueDateFor(new Date("2026-11-30T19:00:00Z"), 0, "Asia/Dhaka").toISOString().slice(0, 10)).toBe("2026-12-01");
  });
});
