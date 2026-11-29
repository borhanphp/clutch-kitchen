import { requireCapability } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/ui";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireCapability("settings");
  const settings = await getSettings();
  const timezones = Intl.supportedValuesOf("timeZone");
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" description="Restaurant details, money and time, and stock rules." />
      <SettingsForm initial={settings} timezones={timezones} />
    </div>
  );
}
