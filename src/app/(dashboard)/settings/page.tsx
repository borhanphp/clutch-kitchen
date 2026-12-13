import { requireCapability } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/ui";
import { SettingsForm } from "./settings-form";
import { getT, titled } from "@/lib/i18n-server";
import { requireTenant } from "@/lib/tenant";
import { planAllows } from "@/lib/plans";
import { publicOrigin } from "@/lib/domains";
import { prisma } from "@/lib/prisma";

export const generateMetadata = titled("Settings");

export default async function SettingsPage() {
  await requireCapability("settings");
  const [settings, tenant, domains] = await Promise.all([
    getSettings(),
    requireTenant(),
    prisma.domain.findMany({ select: { hostname: true, isPrimary: true, verifiedAt: true } }),
  ]);
  const storefront = planAllows(tenant.plan, "storefront") ? { url: publicOrigin(tenant.slug, domains) } : null;
  const timezones = Intl.supportedValuesOf("timeZone");
  const t = await getT();
  return (
    <div className="max-w-3xl">
      <PageHeader title={t("Settings")} description={t("Language and appearance, restaurant details, money and time, and stock rules.")} />
      <SettingsForm initial={settings} timezones={timezones} storefront={storefront} />
    </div>
  );
}
