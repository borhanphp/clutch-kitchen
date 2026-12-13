import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { checkDns, MAX_DOMAINS } from "@/lib/domains";
import { forgetTenantHosts, requireTenant } from "@/lib/tenant";

// Custom-domain changes for the current organization. The owner's Domains page calls these directly;
// the platform admin calls them inside runAsTenant() for the organization it is looking at.

export const domainSelect = {
  id: true,
  hostname: true,
  verifiedAt: true,
  lastCheckedAt: true,
  lastError: true,
  verifyToken: true,
  isPrimary: true,
  createdAt: true,
} as const;

export async function listDomains() {
  return prisma.domain.findMany({ orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: domainSelect });
}

export async function addDomain(hostname: string) {
  if ((await prisma.domain.count()) >= MAX_DOMAINS) throw new ApiError(409, `A restaurant can have up to ${MAX_DOMAINS} domains`);
  const domain = await prisma.domain.create({ data: { hostname }, select: domainSelect });
  // Check straight away: DNS is often set up before the domain is added here.
  return verifyDomain(domain.id).catch(() => domain);
}

export async function verifyDomain(id: string) {
  const domain = await prisma.domain.findUnique({ where: { id }, select: domainSelect });
  if (!domain) throw new ApiError(404, "Domain not found");
  const tenant = await requireTenant();
  const result = await checkDns(domain.hostname, domain.verifyToken, tenant.slug);
  const updated = await prisma.domain.update({
    where: { id },
    data: {
      lastCheckedAt: new Date(),
      lastError: result.ok ? null : result.error,
      // A domain that no longer points at us stops opening the app and gets no new certificate.
      verifiedAt: result.ok ? (domain.verifiedAt ?? new Date()) : null,
    },
    select: domainSelect,
  });
  if (Boolean(updated.verifiedAt) !== Boolean(domain.verifiedAt)) forgetTenantHosts();
  return updated;
}

export async function setPrimaryDomain(id: string | null) {
  await prisma.$transaction(async (tx) => {
    if (id) {
      const d = await tx.domain.findUnique({ where: { id }, select: { verifiedAt: true } });
      if (!d) throw new ApiError(404, "Domain not found");
      if (!d.verifiedAt) throw new ApiError(409, "Verify the domain before making it the main address");
    }
    await tx.domain.updateMany({ where: { isPrimary: true }, data: { isPrimary: false } });
    if (id) await tx.domain.update({ where: { id }, data: { isPrimary: true } });
  });
}

export async function removeDomain(id: string) {
  const { count } = await prisma.domain.deleteMany({ where: { id } });
  if (!count) throw new ApiError(404, "Domain not found");
  forgetTenantHosts();
}
