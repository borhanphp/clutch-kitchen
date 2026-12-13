import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api";
import { getSettings, type AppSettings } from "@/lib/settings";
import { runAsTenant, tenantBySlug, type Tenant } from "@/lib/tenant";
import { isReadOnly, planAllows } from "@/lib/plans";

// The public API behind the restaurant website (../restaurant-website), which shows each restaurant at
// /{slug}. Read-only except for placing an order; no sessions or cookies, so any origin may call it.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

export function preflight() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export function withCors(res: Response) {
  for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
  return res;
}

export type PublicRestaurant = { tenant: Tenant; settings: AppSettings };

/**
 * Runs fn as the restaurant with this slug. With site: true the restaurant must also be showing its
 * website: a plan that includes it, an account in good standing and "Online ordering" switched on in
 * Settings. Tracking an order placed earlier only needs the restaurant to exist.
 */
export async function asRestaurant<T>(slug: string, site: boolean, fn: (r: PublicRestaurant) => Promise<T>): Promise<T> {
  const tenant = await tenantBySlug(slug);
  if (!tenant || tenant.status === "CANCELLED") throw new ApiError(404, "Restaurant not found");
  return runAsTenant({ orgId: tenant.id }, async () => {
    if (site && (!planAllows(tenant.plan, "storefront") || isReadOnly(tenant.status))) {
      throw new ApiError(404, "Restaurant not found");
    }
    const settings = await getSettings();
    if (site && !settings.storefront.enabled) throw new ApiError(404, "Restaurant not found");
    return fn({ tenant, settings });
  });
}
