import { AsyncLocalStorage } from "node:async_hooks";
import type { OrgStatus, Plan } from "@prisma/client";
import { decode } from "next-auth/jwt";
import { rootPrisma } from "@/lib/prisma-root";

// Which organization a request belongs to. Never a request parameter:
//   app.clutchkitchenbd.com, localhost        → the software: the signed-in user's organization, read from
//                                                their signed session cookie (no session, no organization)
//   {slug}.clutchkitchenbd.com, {slug}.localhost → that organization's online ordering page and order tracking
//   any other host                            → a verified custom domain of an organization, the same
//   admin.clutchkitchenbd.com                 → the platform admin, a separate app (../admin): none

export { ROOT_DOMAIN, RESERVED_SLUGS, appOrigin, parseHost, type HostKind } from "@/lib/host";
import { ROOT_DOMAIN, parseHost, type HostKind } from "@/lib/host";

export type Tenant = { id: string; slug: string; name: string; plan: Plan; status: OrgStatus };

// Organization lookups (by hostname and by id) are cached briefly. Changes made here clear them; changes
// made in the platform admin (../admin, a separate process) show up when the entry expires.
const TTL_MS = 60_000;
type Entry = { value: Tenant | null; expires: number };
const globalForTenants = globalThis as unknown as { tenantByHost?: Map<string, Entry>; tenantById?: Map<string, Entry> };
const hostCache = (globalForTenants.tenantByHost ??= new Map());
const idCache = (globalForTenants.tenantById ??= new Map());

export function forgetTenantHosts() {
  hostCache.clear();
  idCache.clear();
}

const SELECT = { id: true, slug: true, name: true, plan: true, status: true } as const;

async function lookup(host: HostKind): Promise<Tenant | null> {
  if (host.kind === "slug") {
    return rootPrisma.organization.findUnique({ where: { slug: host.slug }, select: SELECT });
  }
  if (host.kind === "custom") {
    const domain = await rootPrisma.domain.findUnique({
      where: { hostname: host.hostname },
      select: { verifiedAt: true, organization: { select: SELECT } },
    });
    return domain?.verifiedAt ? domain.organization : null;
  }
  return null;
}

/** The organization a restaurant's own domain belongs to, or null for our own hosts. */
export async function tenantForHost(rawHost: string | null | undefined): Promise<Tenant | null> {
  const key = (rawHost ?? "").toLowerCase();
  const hit = hostCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await lookup(parseHost(rawHost));
  hostCache.set(key, { value, expires: Date.now() + TTL_MS });
  return value;
}

/** A restaurant by its slug, for the public restaurant website (../restaurant-website) and its API. */
export async function tenantBySlug(slug: string): Promise<Tenant | null> {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) return null;
  return tenantForHost(`${slug}.${ROOT_DOMAIN}`);
}

async function tenantById(id: string): Promise<Tenant | null> {
  const hit = idCache.get(id);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await rootPrisma.organization.findUnique({ where: { id }, select: SELECT });
  idCache.set(id, { value, expires: Date.now() + TTL_MS });
  return value;
}

// ── Request scope ─────────────────────────────────────────────────────────────

type Scope = { orgId: string; branchId?: string };
const scopeStorage = new AsyncLocalStorage<Scope>();

/** Runs fn as the given organization: for sign-in, scripts, the seed and tests. */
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

// NextAuth's session cookie: the __Secure- name over HTTPS, the plain one on http://localhost.
const SESSION_COOKIES = ["__Secure-next-auth.session-token", "next-auth.session-token"];

/**
 * The organization in the request's session cookie. Read straight from the signed token, not through
 * getServerSession: the session callbacks query the database, and those queries need this answer first.
 * The cookie is encrypted with NEXTAUTH_SECRET, so its organization cannot be forged or edited.
 */
async function sessionOrgId(): Promise<string | null> {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) return null;
  try {
    const { cookies } = await import("next/headers");
    const jar = await cookies();
    const raw = SESSION_COOKIES.map((name) => jar.get(name)?.value).find(Boolean);
    if (!raw) return null;
    const token = await decode({ token: raw, secret });
    return typeof token?.orgId === "string" && token.orgId ? token.orgId : null;
  } catch {
    return null; // not inside a request, or a cookie we cannot read
  }
}

/** The organization of the current request, from its host (restaurant domains) or its session (the app). */
async function requestTenant(): Promise<Tenant | null> {
  const host = await requestHost();
  if (host === null) return null;
  const kind = parseHost(host).kind;
  if (kind === "slug" || kind === "custom") return tenantForHost(host);
  if (kind === "admin") return null;
  const orgId = await sessionOrgId();
  return orgId ? tenantById(orgId) : null;
}

/** The organization of the current request, or null (signed out on the app, the admin host). */
export async function getTenant(): Promise<Tenant | null> {
  const explicit = explicitScope();
  if (explicit) return tenantById(explicit.orgId);
  return requestTenant();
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
  if ((await requestHost()) === null) throw new NoTenantError("Database query outside a request: wrap it in runAsTenant()");
  const tenant = await requestTenant();
  if (!tenant) throw new NoTenantError();
  return tenant.id;
}
