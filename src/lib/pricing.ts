export type DiscountInput = { type: "PERCENT" | "FIXED"; value: number } | null;

export type PricingInput = {
  lines: { unitPrice: number; quantity: number }[];
  discount?: DiscountInput;
  taxRate: number;
  tip?: number;
};

export type PricingResult = {
  subtotal: number;
  discount: number;
  taxable: number;
  tax: number;
  tip: number;
  total: number;
};

export const toCents = (n: number) => Math.round(n * 100);
export const fromCents = (c: number) => c / 100;

export function round2(n: number) {
  return fromCents(toCents(n));
}

export function computeTotals({ lines, discount, taxRate, tip = 0 }: PricingInput): PricingResult {
  const subtotalC = lines.reduce((s, l) => s + toCents(l.unitPrice) * l.quantity, 0);

  let discountC = 0;
  if (discount && discount.value > 0) {
    discountC =
      discount.type === "PERCENT"
        ? Math.round((subtotalC * Math.min(discount.value, 100)) / 100)
        : Math.min(toCents(discount.value), subtotalC);
  }

  const taxableC = subtotalC - discountC;
  const taxC = Math.round(taxableC * Math.max(taxRate, 0));
  const tipC = Math.max(toCents(tip), 0);

  return {
    subtotal: fromCents(subtotalC),
    discount: fromCents(discountC),
    taxable: fromCents(taxableC),
    tax: fromCents(taxC),
    tip: fromCents(tipC),
    total: fromCents(taxableC + taxC + tipC),
  };
}

export type PaymentInput = { method: string; amount: number; tendered?: number };

export function settlePayments(total: number, payments: PaymentInput[]) {
  const paidC = payments.reduce((s, p) => s + toCents(p.amount), 0);
  const totalC = toCents(total);
  const cash = payments.filter((p) => p.method === "CASH");
  const cashC = cash.reduce((s, p) => s + toCents(p.amount), 0);
  const tenderedC = cash.reduce((s, p) => s + toCents(p.tendered ?? p.amount), 0);

  return {
    balanced: paidC === totalC,
    remaining: fromCents(totalC - paidC),
    amountTendered: cash.length ? fromCents(tenderedC) : null,
    changeDue: cash.length ? fromCents(Math.max(tenderedC - cashC, 0)) : null,
    tenderShort: cash.length > 0 && tenderedC < cashC,
  };
}
