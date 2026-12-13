import { describe, expect, it } from "vitest";
import { leftByMethod, lineRefund, pointsToTakeBack, refundable, shareOut, splitRefund, suggestRefund, type RefundOrder } from "./refund-math";

// 1000 of food, 10% off (900), 5% tax (45), 55 tip: total 1000.
const order: RefundOrder = { subtotal: 1000, discount: 100, tax: 45, tip: 55, total: 1000, refunded: 0 };

describe("refunds", () => {
  it("pays back an item's share after discount, plus its tax", () => {
    const r = lineRefund(order, 200, 1);
    expect(Math.round(r.net * 100) / 100).toBe(180);
    expect(Math.round(r.tax * 100) / 100).toBe(9);
    expect(suggestRefund(order, [{ unitPrice: 200, quantity: 2 }])).toBe(378);
  });

  it("never suggests more than is left to refund", () => {
    const part = { ...order, refunded: 900 };
    expect(refundable(part)).toBe(100);
    expect(suggestRefund(part, [{ unitPrice: 1000, quantity: 1 }])).toBe(100);
  });

  it("splits money into sales and tax, leaving any tip out", () => {
    expect(splitRefund(order, 189)).toEqual({ net: 180, tax: 9 });
    // The whole bill: 900 sales + 45 tax; the 55 tip is neither.
    expect(splitRefund(order, 1000)).toEqual({ net: 900, tax: 45 });
  });

  it("shares an amount out in whole cents that add up", () => {
    const parts = shareOut(100, [1, 1, 1]);
    expect(Math.round(parts.reduce((s, p) => s + p, 0) * 100)).toBe(10000);
    expect(parts).toEqual([33.34, 33.33, 33.33]);
    expect(shareOut(10, [0, 3])).toEqual([0, 10]);
  });

  it("takes back the refunded share of earned points, all of them on a full refund", () => {
    expect(pointsToTakeBack(10, 250, 1000)).toBe(2);
    expect(pointsToTakeBack(10, 1000, 1000)).toBe(10);
    expect(pointsToTakeBack(0, 500, 1000)).toBe(0);
  });
});

describe("refund limits by payment method", () => {
  it("never pays out more cash than came in as cash", () => {
    // Order #1002: 500 by card, 256 in cash.
    const left = leftByMethod([{ method: "CARD", amount: 500 }, { method: "CASH", amount: 256 }], []);
    expect(left).toEqual({ CARD: 500, CASH: 256 });
  });

  it("takes earlier refunds off the method they were paid back by", () => {
    const left = leftByMethod(
      [{ method: "CARD", amount: 500 }, { method: "CASH", amount: 256 }],
      [{ method: "CASH", amount: 200 }, { method: "CARD", amount: 100.1 }],
    );
    expect(left).toEqual({ CARD: 399.9, CASH: 56 });
  });

  it("has nothing left for a method the guest did not pay with", () => {
    expect(leftByMethod([{ method: "CARD", amount: 50 }], []).CASH).toBeUndefined();
  });
});
