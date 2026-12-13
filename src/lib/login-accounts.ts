import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";
import { rootPrisma } from "@/lib/prisma-root";
import { parseLoginId } from "@/lib/login-id";
import { clearFailures, isLimited, recordFailure } from "@/lib/rate-limit";
import { pickAccount, type LoginAccount } from "@/lib/login-pick";

// Every restaurant signs in on one address (app.clutchkitchenbd.com), so a login is looked up across all
// organizations. Logins are unique only within an organization: the same mobile number may be staff at
// two restaurants. Only accounts whose password matches count, and only those are ever shown back.

const MAX_ATTEMPTS = 5;
const LOCK_WINDOW_MS = 15 * 60 * 1000;
// A login shared by more accounts than this is not a real person's; checking each costs a bcrypt compare.
const MAX_CANDIDATES = 10;

export type MatchResult =
  | { status: "none" }
  | { status: "locked" }
  | { status: "inactive" }
  | { status: "ok"; accounts: LoginAccount[] };

/** Accounts, across all restaurants, whose login and password match. Rate limited per login. */
export async function matchAccounts(login: string, password: string): Promise<MatchResult> {
  const id = parseLoginId(login);
  if (!id || !password) return { status: "none" };
  const key = `login:${id.field}:${id.value}`;
  if (isLimited(key, MAX_ATTEMPTS)) return { status: "locked" };

  const candidates = await rootPrisma.user.findMany({
    // Cancelled restaurants cannot sign in; suspended ones can, read-only.
    where: { [id.field]: id.value, organization: { status: { not: "CANCELLED" } } },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      active: true,
      passwordHash: true,
      organization: { select: { id: true, name: true, slug: true } },
    },
    orderBy: { createdAt: "asc" },
    take: MAX_CANDIDATES,
  });
  const checks = await Promise.all(candidates.map((u) => bcrypt.compare(password, u.passwordHash)));
  const valid = candidates.filter((_, i) => checks[i]);
  if (valid.length === 0) {
    recordFailure(key, LOCK_WINDOW_MS);
    return { status: "none" };
  }
  clearFailures(key);
  const active = valid.filter((u) => u.active);
  if (active.length === 0) return { status: "inactive" };
  return {
    status: "ok",
    accounts: active.map((u) => ({
      userId: u.id,
      orgId: u.organization.id,
      orgName: u.organization.name,
      orgSlug: u.organization.slug,
      name: u.name,
      email: u.email,
      role: u.role as Role,
    })),
  };
}

export { pickAccount, type LoginAccount };
