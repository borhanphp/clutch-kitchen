// Which part of the platform a hostname belongs to. Pure, so the edge middleware can use it.
//   clutchkitchenbd.com, www.…, localhost   → the marketing site (no tenant)
//   admin.clutchkitchenbd.com, admin.localhost → the platform admin, a separate app (../admin)
//   app.clutchkitchenbd.com, app.localhost     → the shared sign-in portal: asks which restaurant (no tenant)
//   {slug}.clutchkitchenbd.com, {slug}.localhost → the organization with that slug
//   any other host                          → a verified custom domain of an organization

export const ROOT_DOMAIN = (process.env.ROOT_DOMAIN || "clutchkitchenbd.com").toLowerCase();

// Subdomains no organization may take as its slug.
export const RESERVED_SLUGS = new Set([
  "www", "admin", "app", "api", "tenants", "mail", "static", "status", "help", "docs", "blog", "localhost",
]);

export type HostKind =
  | { kind: "marketing" }
  | { kind: "admin" }
  | { kind: "portal" }
  | { kind: "slug"; slug: string }
  | { kind: "custom"; hostname: string };

export function parseHost(rawHost: string | null | undefined): HostKind {
  const host = (rawHost ?? "").trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (!host || host === "localhost" || host === "127.0.0.1" || host === "[::1]") return { kind: "marketing" };
  if (host === ROOT_DOMAIN || host === `www.${ROOT_DOMAIN}`) return { kind: "marketing" };
  if (host === `admin.${ROOT_DOMAIN}`) return { kind: "admin" };
  if (host === `app.${ROOT_DOMAIN}`) return { kind: "portal" };
  for (const suffix of [`.${ROOT_DOMAIN}`, ".localhost"]) {
    if (host.endsWith(suffix)) {
      const label = host.slice(0, -suffix.length);
      if (label === "admin") return { kind: "admin" };
      if (label === "app") return { kind: "portal" };
      if (label && !label.includes(".") && !RESERVED_SLUGS.has(label)) return { kind: "slug", slug: label };
      return { kind: "marketing" };
    }
  }
  return { kind: "custom", hostname: host };
}
