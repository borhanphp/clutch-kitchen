import type { OrgStatus, Plan } from "@prisma/client";

// What each package includes beyond the core POS (see the pricing section of the website, ../website).
export type Feature = "storefront" | "marketing";

const FEATURES: Record<Plan, Feature[]> = {
  BASIC: [],
  STANDARD: ["storefront"],
  PREMIUM: ["storefront", "marketing"],
};

export const PLANS: Plan[] = ["BASIC", "STANDARD", "PREMIUM"];

export function planAllows(plan: Plan | null | undefined, feature: Feature): boolean {
  return plan ? FEATURES[plan].includes(feature) : false;
}

/** Suspended and cancelled organizations can read their data but not change it. */
export function isReadOnly(status: OrgStatus | null | undefined): boolean {
  return status === "SUSPENDED" || status === "CANCELLED";
}
