import { AsyncLocalStorage } from "node:async_hooks";
import type { OrgStatus, Plan } from "@prisma/client";
import { rootPrisma } from "@/lib/prisma-root";

// Which organization a request belongs to. The hostname decides it, never a request parameter:
//   clutchkitchenbd.com, www.…, localhost   → the marketing site (no tenant)
//   admin.clutchkitchenbd.com, admin.localhost → the platform admin (no tenant)
//   app.clutchkitchenbd.com, app.localhost     → the shared sign-in portal (no tenant)
//   {slug}.clutchkitchenbd.com, {slug}.localhost → the organization with that slug
//   any other host                          → a verified custom domain of an organization

export { ROOT_DOMAIN, RESERVED_SLUGS, parseHost, type HostKind } from "@/lib/host";
import { parseHost, type HostKind } from "@/lib/host";

// Single-tenant compatibility: hosts that name no organization (localhost, an old deployment's own
// domain) use this one. Leave unset once every restaurant has its own subdomain.
const FALLBACK_SLUG = process.env.TENANT_FALLBACK_SLUG?.trim().toLowerCase() || null;

export type Tenant = { id: string; slug: string; name: string; plan: Plan; status: OrgStatus };

// Host → organization lookups are cached briefly. Changes made here clear them; changes made in the platform
// admin (../admin, a separate process) show up when the entry expires.
const TTL_MS = 60_000;
const globalForTenants = globalThis as unknown as { tenantByHost: Map<string, { value: Tenant | null; expires: number }> };
const hostCache = (globalForTenants.tenantByHost ??= new Map());

export function forgetTenantHosts() {
  hostCache.clear();
}

const SELECT = { id: true, slug: true, name: true, plan: true, status: true } as const;

async function lookup(host: HostKind): Promise<Tenant | null> {
  let found: Tenant | null = null;
  if (host.kind === "slug") {
    found = await rootPrisma.organization.findUnique({ where: { slug: host.slug }, select: SELECT });
  } else if (host.kind === "custom") {
    const domain = await rootPrisma.domain.findUnique({
      where: { hostname: host.hostname },
      select: { verifiedAt: true, organization: { select: SELECT } },
    });
    found = domain?.verifiedAt ? domain.organization : null;
  }
  if (found || host.kind === "admin" || host.kind === "portal" || host.kind === "slug" || !FALLBACK_SLUG) return found;
  return rootPrisma.organization.findUnique({ where: { slug: FALLBACK_SLUG }, select: SELECT });
}

export async function tenantForHost(rawHost: string | null | undefined): Promise<Tenant | null> {
  const key = (rawHost ?? "").toLowerCase();
  const hit = hostCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await lookup(parseHost(rawHost));
  hostCache.set(key, { value, expires: Date.now() + TTL_MS });
  return value;
}

// ── Request scope ─────────────────────────────────────────────────────────────

type Scope = { orgId: string; branchId?: string };
const scopeStorage = new AsyncLocalStorage<Scope>();

/** Runs fn as the given organization: for scripts, the seed, tests and the platform admin. */
export function runAsTenant<T>(scope: Scope, fn: () => T): T {
  return scopeStorage.run(scope, fn);
}

export function explicitScope(): Scope | undefined {
  return scopeStorage.getStore();
}

export class NoTenantError extends Error {
  constructor(message = "No organization for this request") {
    super(message);
  }
}

async function requestHost(): Promise<string | null> {
  try {
    const { headers } = await import("next/headers");
    return (await headers()).get("host");
  } catch {
    return null; // not inside a request
  }
}

/** The organization of the current request, or null on the marketing site and admin host. */
export async function getTenant(): Promise<Tenant | null> {
  const explicit = explicitScope();
  if (explicit) {
    return rootPrisma.organization.findUnique({ where: { id: explicit.orgId }, select: SELECT });
  }
  const host = await requestHost();
  return host === null ? null : tenantForHost(host);
}

export async function requireTenant(): Promise<Tenant> {
  const tenant = await getTenant();
  if (!tenant) throw new NoTenantError();
  return tenant;
}

/** Used by the scoped Prisma client on every query; throws rather than run unscoped. */
export async function currentOrgId(): Promise<string> {
  const explicit = explicitScope();
  if (explicit) return explicit.orgId;
  const host = await requestHost();
  if (host === null) throw new NoTenantError("Database query outside a request: wrap it in runAsTenant()");
  const tenant = await tenantForHost(host);
  if (!tenant) throw new NoTenantError();
  return tenant.id;
}
