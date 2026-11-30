import { requireCapability } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/ui";
import { SettingsForm } from "./settings-form";
import { getT, titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Settings");

export default async function SettingsPage() {
  await requireCapability("settings");
  const settings = await getSettings();
  const timezones = Intl.supportedValuesOf("timeZone");
  const t = await getT();
  return (
    <div className="max-w-3xl">
      <PageHeader title={t("Settings")} description={t("Language and appearance, restaurant details, money and time, and stock rules.")} />
      <SettingsForm initial={settings} timezones={timezones} />
    </div>
  );
}
