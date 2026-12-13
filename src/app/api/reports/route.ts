import { route } from "@/lib/api";
import { can } from "@/lib/permissions";
import { resolveRange } from "@/lib/dates";
import { getReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { branchView } from "@/lib/branch";

export const GET = route("reports:today", async ({ req, session }) => {
  const full = can(session.user.role, "reports:full");
  const sp = req.nextUrl.searchParams;
  const settings = await getSettings();
  const range = full
    ? resolveRange(sp.get("period"), sp.get("from"), sp.get("to"), settings.timezone)
    : resolveRange("today", null, null, settings.timezone);
  const view = await branchView(full ? sp.get("branch") : null);
  return getReport(range, settings.timezone, { includeProfit: full, where: view.where });
});
