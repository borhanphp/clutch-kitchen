import { describe, expect, it } from "vitest";
import { maxRedeemable, pointsEarned, pointsValue } from "./loyalty-math";

const rules = { enabled: true, spendPerPoint: 100, pointValue: 1, minRedeem: 0 };

describe("loyalty maths", () => {
  it("earns one point per full spend step", () => {
    expect(pointsEarned(300, rules)).toBe(3);
    expect(pointsEarned(299.99, rules)).toBe(2);
    expect(pointsEarned(0, rules)).toBe(0);
    expect(pointsEarned(500, { ...rules, enabled: false })).toBe(0);
  });

  it("values points", () => {
    expect(pointsValue(25, { ...rules, pointValue: 0.5 })).toBe(12.5);
  });

  it("never redeems more than the balance or the bill", () => {
    expect(maxRedeemable(40, 1000, rules)).toBe(40);
    expect(maxRedeemable(400, 120.5, rules)).toBe(120);
    expect(maxRedeemable(30, 1000, { ...rules, minRedeem: 50 })).toBe(0);
    expect(maxRedeemable(0, 1000, rules)).toBe(0);
  });
});
