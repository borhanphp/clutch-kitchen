// How an order is named to people: #1091 for a single-branch restaurant, DHN-1091 once it has branches,
// because each branch numbers its own orders.

export function orderRef(orderNumber: number, branchCode?: string | null): string {
  return branchCode ? `${branchCode}-${orderNumber}` : `#${orderNumber}`;
}

/** Reads "1091", "#1091", "DHN-1091" or "dhn 1091" from a search box. */
export function parseOrderRef(q: string | null | undefined): { code: string | null; orderNumber: number } | null {
  const m = q?.trim().match(/^(?:([a-z0-9]{2,6})[\s-]+|#)?(\d{1,9})$/i);
  if (!m) return null;
  const orderNumber = Number(m[2]);
  return orderNumber > 0 ? { code: m[1]?.toUpperCase() ?? null, orderNumber } : null;
}
