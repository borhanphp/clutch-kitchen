import { requireSession } from "@/lib/session";
import { enumLabel } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { AccountForms } from "./account-forms";
import { getT, titled } from "@/lib/i18n-server";

export const generateMetadata = titled("My account");

export default async function AccountPage() {
  const session = await requireSession();
  const t = await getT();
  return (
    <div className="max-w-2xl">
      <PageHeader title={t("My account")} description={[session.user.email, t(enumLabel(session.user.role))].filter(Boolean).join(" · ")} />
      <AccountForms name={session.user.name} />
    </div>
  );
}
