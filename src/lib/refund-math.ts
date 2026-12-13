// Refund arithmetic, shared by the server and the refund screen.

export type RefundOrder = { subtotal: number; discount: number; tax: number; tip: number; total: number; refunded: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What is still left to pay back on an order. */
export const refundable = (o: RefundOrder) => Math.max(0, round2(o.total - o.refunded));

/** What the guest paid for `qty` of a line: its price after the order discount, plus its share of the tax. */
export function lineRefund(o: RefundOrder, unitPrice: number, qty: number) {
  const goods = o.subtotal - o.discount;
  if (!(o.subtotal > 0) || !(goods > 0)) return { net: 0, tax: 0, amount: 0 };
  const net = (unitPrice * qty * goods) / o.subtotal;
  const tax = (net * o.tax) / goods;
  return { net, tax, amount: net + tax };
}

/** Suggested refund for some items, never more than is left to refund. */
export function suggestRefund(o: RefundOrder, picks: { unitPrice: number; quantity: number }[]) {
  const amount = picks.reduce((s, p) => s + lineRefund(o, p.unitPrice, p.quantity).amount, 0);
  return Math.min(round2(amount), refundable(o));
}

/** Splits money paid back into its sales part and its tax part; anything beyond the food and tax is tip. */
export function splitRefund(o: RefundOrder, amount: number) {
  const goods = o.subtotal - o.discount + o.tax;
  if (!(goods > 0)) return { net: 0, tax: 0 };
  const part = Math.min(amount, goods);
  const net = round2((part * (o.subtotal - o.discount)) / goods);
  return { net, tax: round2(part - net) };
}

/** Shares `total` across weights in cents, so the parts always add up exactly. */
export function shareOut(total: number, weights: number[]) {
  const sum = weights.reduce((s, w) => s + w, 0);
  const cents = Math.round(total * 100);
  if (!(sum > 0)) return weights.map(() => 0);
  const parts = weights.map((w) => Math.floor((cents * w) / sum));
  // Leftover cents go to the biggest shares first.
  const order = weights.map((w, i) => [w, i] as const).filter(([w]) => w > 0).sort((a, b) => b[0] - a[0]).map(([, i]) => i);
  let left = cents - parts.reduce((s, p) => s + p, 0);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) parts[order[k]] += 1;
  return parts.map((p) => p / 100);
}

/** Loyalty points to have taken back once `refundedTotal` of the order has been refunded. */
export function pointsToTakeBack(earned: number, refundedTotal: number, orderTotal: number) {
  if (!(earned > 0) || !(orderTotal > 0)) return 0;
  return Math.min(earned, Math.floor((earned * refundedTotal) / orderTotal + 1e-9));
}

/**
 * Money that can still be paid back by each method: what the guest paid that way, less what was already
 * refunded that way. A refund never hands out more cash than came in as cash, or the drawer stops adding up.
 */
export function leftByMethod(payments: { method: string; amount: number }[], refunds: { method: string; amount: number }[]) {
  const left: Record<string, number> = {};
  for (const p of payments) left[p.method] = (left[p.method] ?? 0) + p.amount;
  for (const r of refunds) left[r.method] = (left[r.method] ?? 0) - r.amount;
  return Object.fromEntries(Object.entries(left).map(([m, v]) => [m, Math.max(0, round2(v))])) as Record<string, number>;
}
