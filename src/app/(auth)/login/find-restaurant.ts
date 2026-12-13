"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ROOT_DOMAIN, parseHost, tenantForHost } from "@/lib/tenant";
import { isLimited, recordFailure } from "@/lib/rate-limit";
import { LAST_RESTAURANT_COOKIE } from "./restaurant-cookie";

const MAX_MISSES = 20;
const MISS_WINDOW_MS = 10 * 60 * 1000;

export type FindState = { error?: string; value?: string };

/** "Kacchi-Ghor", "kacchi-ghor.clutchkitchenbd.com" or "https://kacchi-ghor.clutchkitchenbd.com/login" → "kacchi-ghor". */
function toSlug(raw: string) {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(new RegExp(`\\.(?:${ROOT_DOMAIN.replace(/\./g, "\\.")}|localhost)(?::\\d+)?$`), "");
}

// The shared portal (app.clutchkitchenbd.com) holds no accounts: it sends staff to their restaurant's own
// domain, where sign-in and every page are limited to that restaurant.
export async function findRestaurant(_prev: FindState, form: FormData): Promise<FindState> {
  const value = String(form.get("restaurant") ?? "");
  const slug = toSlug(value);
  if (!slug) return { value, error: "রেস্টুরেন্টের আইডি লিখুন।" };
  if (!/^[a-z0-9-]{1,63}$/.test(slug)) return { value, error: "আইডিতে শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা আর ড্যাশ (-) থাকে।" };

  const h = await headers();
  const portal = h.get("host") ?? "";
  if (parseHost(portal).kind !== "portal") return { value, error: "এই ঠিকানা থেকে রেস্টুরেন্ট খোঁজা যায় না।" };

  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const key = `find-restaurant:${ip}`;
  if (isLimited(key, MAX_MISSES)) return { value, error: "অনেকবার ভুল হয়েছে। কয়েক মিনিট পরে আবার চেষ্টা করুন।" };

  // Only a real restaurant subdomain counts: reserved names (admin, app, www…) never match.
  const base = portal.toLowerCase().replace(/^app\./, ""); // clutchkitchenbd.com, or localhost:3000 in development
  const target = `${slug}.${base}`;
  const tenant = parseHost(target).kind === "slug" ? await tenantForHost(target) : null;
  if (!tenant) {
    recordFailure(key, MISS_WINDOW_MS);
    return { value, error: "এই আইডিতে কোনো রেস্টুরেন্ট পাওয়া যায়নি। বানান মিলিয়ে দেখুন, অথবা মালিককে জিজ্ঞেস করুন।" };
  }

  (await cookies()).set(LAST_RESTAURANT_COOKIE, tenant.slug, {
    httpOnly: true,
    sameSite: "lax",
    secure: !base.startsWith("localhost"),
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });

  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() || (base.startsWith("localhost") ? "http" : "https");
  redirect(`${proto}://${tenant.slug}.${base}/login`);
}
