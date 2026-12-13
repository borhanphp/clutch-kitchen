import type { Role } from "@prisma/client";

export type LoginAccount = {
  userId: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  name: string;
  email: string | null;
  role: Role;
};

export type Pick = { kind: "account"; account: LoginAccount } | { kind: "choose" } | { kind: "none" };

/**
 * Which account a sign-in uses. One match signs straight in; several need the person to name the
 * restaurant (orgId), and an orgId only ever selects among accounts whose password already matched.
 */
export function pickAccount(accounts: LoginAccount[], orgId?: string | null): Pick {
  if (orgId) {
    const account = accounts.find((a) => a.orgId === orgId);
    return account ? { kind: "account", account } : { kind: "none" };
  }
  if (accounts.length === 1) return { kind: "account", account: accounts[0] };
  return accounts.length > 1 ? { kind: "choose" } : { kind: "none" };
}
