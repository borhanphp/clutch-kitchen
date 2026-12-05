// Stock expiry arithmetic, shared by the server and the screens.

export type BatchIn = { id: string; quantity: number; receivedAt: Date | string };

/**
 * What is left of each open lot, assuming the oldest stock is used first: the quantity on hand
 * belongs to the newest lots, and older lots are used up once it runs out.
 */
export function batchesLeft(onHand: number, batches: BatchIn[]) {
  const newestFirst = [...batches].sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
  const left = new Map<string, number>();
  let pool = Math.max(onHand, 0);
  for (const b of newestFirst) {
    const take = Math.min(b.quantity, pool);
    left.set(b.id, Math.round(take * 1000) / 1000);
    pool -= take;
  }
  return left;
}

/** YYYY-MM-DD plus whole days. */
export function addDays(ymd: string, days: number) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `today` to `expiresOn` (negative once past). */
export function daysUntil(expiresOn: string, today: string) {
  return Math.round((new Date(`${expiresOn}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000);
}

export type ExpiryStatus = "expired" | "soon" | "ok";

/** Stock is expired after its expiry day, and "soon" within the warning window (the expiry day itself counts as soon). */
export function expiryStatus(expiresOn: string, today: string, warnDays: number): ExpiryStatus {
  const days = daysUntil(expiresOn, today);
  if (days < 0) return "expired";
  if (days <= warnDays) return "soon";
  return "ok";
}
