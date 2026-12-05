// Loyalty arithmetic shared by the till and the server, so both always agree on the numbers.

export type LoyaltyRules = {
  enabled: boolean;
  spendPerPoint: number; // money spent for one point
  pointValue: number; // what one point is worth when redeemed
  minRedeem: number; // fewest points that can be used at once
};

const cents = (v: number) => Math.round(v * 100) / 100;

/** Points earned on what the guest actually paid for (after discounts and points used; not tax or tip). */
export function pointsEarned(base: number, rules: LoyaltyRules) {
  if (!rules.enabled || rules.spendPerPoint <= 0 || base <= 0) return 0;
  // A hair of tolerance so ৳300.00 / ৳100 is 3, not 2.9999.
  return Math.floor(base / rules.spendPerPoint + 1e-9);
}

export function pointsValue(points: number, rules: LoyaltyRules) {
  return cents(points * rules.pointValue);
}

/** The most points that can go on a bill: no more than the guest has, nor more than the bill needs. */
export function maxRedeemable(balance: number, billTotal: number, rules: LoyaltyRules) {
  if (!rules.enabled || rules.pointValue <= 0 || balance <= 0 || billTotal <= 0) return 0;
  const cap = Math.min(balance, Math.floor(billTotal / rules.pointValue + 1e-9));
  return cap >= rules.minRedeem ? cap : 0;
}
