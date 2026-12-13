// What an edit changed, for audit log summaries: only the fields whose value moved, old → new.

const label = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();

/** A stored value as the audit log shows it. Dates are date columns (UTC midnight): shown as the day. */
export function auditValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "(none)";
  if (typeof v === "boolean") return v ? "on" : "off";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  // Prisma decimals: compare and show 500 and 500.00 alike.
  if (typeof v === "object" && v && "toNumber" in v && typeof v.toNumber === "function") return String(v.toNumber());
  const s = String(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
}

/**
 * "amount: 500 → 450; date: 2026-03-01 → 2026-03-04" for the given fields that differ. names renames a
 * field, show formats its values (an id as a branch name, say).
 */
export function describeChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  keys: string[],
  options: { names?: Record<string, string>; show?: Record<string, (v: unknown) => string> } = {},
): string {
  return keys
    .flatMap((k) => {
      const fmt = options.show?.[k] ?? auditValue;
      const was = fmt(before[k]);
      const now = fmt(after[k]);
      return was === now ? [] : [`${options.names?.[k] ?? label(k)}: ${was} → ${now}`];
    })
    .join("; ");
}
