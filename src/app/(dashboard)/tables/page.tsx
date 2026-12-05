import { requireCapability } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getFloor } from "@/lib/tables";
import { titled } from "@/lib/i18n-server";
import { TablesClient } from "./tables-client";

export const generateMetadata = titled("Tables");
export const dynamic = "force-dynamic";

export default async function TablesPage() {
  const session = await requireCapability("pos");
  return <TablesClient tables={await getFloor()} canEdit={can(session.user.role, "tables:edit")} />;
}
