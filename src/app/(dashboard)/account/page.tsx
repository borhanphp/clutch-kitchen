import { requireSession } from "@/lib/session";
import { enumLabel } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { AccountForms } from "./account-forms";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const session = await requireSession();
  return (
    <div className="max-w-2xl">
      <PageHeader title="My account" description={`${session.user.email} · ${enumLabel(session.user.role)}`} />
      <AccountForms name={session.user.name} />
    </div>
  );
}
