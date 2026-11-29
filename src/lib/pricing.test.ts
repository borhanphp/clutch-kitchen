import { describe, expect, it } from "vitest";
import { computeTotals, settlePayments } from "./pricing";

describe("computeTotals", () => {
  it("computes tax on the subtotal without float drift", () => {
    const t = computeTotals({ lines: [{ unitPrice: 0.1, quantity: 3 }], taxRate: 0.08 });
    expect(t.subtotal).toBe(0.3);
    expect(t.tax).toBe(0.02);
    expect(t.total).toBe(0.32);
  });

  it("applies percent discounts before tax and keeps tips untaxed", () => {
    const t = computeTotals({
      lines: [{ unitPrice: 12.99, quantity: 2 }],
      discount: { type: "PERCENT", value: 10 },
      taxRate: 0.08,
      tip: 3,
    });
    expect(t.subtotal).toBe(25.98);
    expect(t.discount).toBe(2.6);
    expect(t.taxable).toBe(23.38);
    expect(t.tax).toBe(1.87);
    expect(t.total).toBe(28.25);
  });

  it("caps fixed discounts at the subtotal and percent discounts at 100%", () => {
    expect(computeTotals({ lines: [{ unitPrice: 5, quantity: 1 }], discount: { type: "FIXED", value: 50 }, taxRate: 0.1 }).total).toBe(0);
    expect(computeTotals({ lines: [{ unitPrice: 5, quantity: 1 }], discount: { type: "PERCENT", value: 150 }, taxRate: 0.1 }).discount).toBe(5);
  });

  it("ignores negative tips", () => {
    expect(computeTotals({ lines: [{ unitPrice: 10, quantity: 1 }], taxRate: 0, tip: -5 }).total).toBe(10);
  });
});

describe("settlePayments", () => {
  it("accepts split payments that add up exactly", () => {
    const s = settlePayments(28.25, [
      { method: "CARD", amount: 20 },
      { method: "CASH", amount: 8.25, tendered: 10 },
    ]);
    expect(s.balanced).toBe(true);
    expect(s.changeDue).toBe(1.75);
    expect(s.tenderShort).toBe(false);
  });

  it("flags short payments and short cash", () => {
    expect(settlePayments(10, [{ method: "CARD", amount: 9.99 }]).remaining).toBe(0.01);
    expect(settlePayments(10, [{ method: "CASH", amount: 10, tendered: 5 }]).tenderShort).toBe(true);
  });

  it("reports no cash fields when nothing is paid in cash", () => {
    const s = settlePayments(10, [{ method: "CARD", amount: 10 }]);
    expect(s.amountTendered).toBeNull();
    expect(s.changeDue).toBeNull();
  });
});
