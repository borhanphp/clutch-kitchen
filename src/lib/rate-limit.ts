// In-memory, per-instance limiter. Use a shared store (e.g. Redis) when running multiple instances.
type Entry = { count: number; resetAt: number };
const buckets = new Map<string, Entry>();

export function isLimited(key: string, max: number) {
  const entry = buckets.get(key);
  if (!entry || entry.resetAt < Date.now()) return false;
  return entry.count >= max;
}

export function recordFailure(key: string, windowMs: number) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

export function clearFailures(key: string) {
  buckets.delete(key);
}
