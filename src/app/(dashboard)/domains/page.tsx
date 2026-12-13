import { requireCapability } from "@/lib/session";
import { requireTenant, ROOT_DOMAIN } from "@/lib/tenant";
import { CNAME_TARGET, SERVER_IPS, TXT_PREFIX } from "@/lib/domains";
import { listDomains } from "@/lib/domain-ops";
import { titled } from "@/lib/i18n-server";
import { DomainsClient } from "./domains-client";

export const generateMetadata = titled("Domains");

export default async function DomainsPage() {
  await requireCapability("domains");
  const [tenant, domains] = await Promise.all([requireTenant(), listDomains()]);
  return (
    <DomainsClient
      subdomain={`${tenant.slug}.${ROOT_DOMAIN}`}
      cnameTarget={CNAME_TARGET}
      serverIps={SERVER_IPS}
      txtPrefix={TXT_PREFIX}
      domains={domains.map((d) => ({
        ...d,
        verifiedAt: d.verifiedAt?.toISOString() ?? null,
        lastCheckedAt: d.lastCheckedAt?.toISOString() ?? null,
        createdAt: d.createdAt.toISOString(),
      }))}
    />
  );
}
