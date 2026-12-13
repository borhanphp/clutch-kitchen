import { ArrowLeft } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { makeFormatter } from "@/lib/format";
import { getExpiryList } from "@/lib/expiry";
import { getT, titled } from "@/lib/i18n-server";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, Segmented, Stat, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { BatchActions } from "./batch-actions";

export const generateMetadata = titled("Expiry");

export const dynamic = "force-dynamic";

export default async function ExpiryPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const session = await requireCapability("inventory:view");
  const sp = await searchParams;
  const all = sp.show === "all";
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();
  const rows = await getExpiryList(settings, all ? {} : { withinDays: settings.expiryWarnDays });
  const canEdit = can(session.user.role, "inventory:edit");
  const expired = rows.filter((r) => r.status === "expired");
  const soon = rows.filter((r) => r.status === "soon");
  const sum = (list: typeof rows) => list.reduce((s, r) => s + r.value, 0);

  const when = (days: number) =>
    days < 0
      ? t((-days) === 1 ? "Expired {n} day ago" : "Expired {n} days ago", { n: -days })
      : days === 0
        ? t("Expires today")
        : days === 1
          ? t("Expires tomorrow")
          : t(days === 1 ? "In {n} day" : "In {n} days", { n: days });

  return (
    <div className="max-w-5xl">
      <ButtonLink href="/inventory" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Inventory")}
      </ButtonLink>
      <PageHeader
        title={t("Expiry")}
        description={t("Stock with an expiry date, assuming the oldest stock is used first. Flagged {n} days ahead (change it in Settings).", {
          n: settings.expiryWarnDays,
        })}
        actions={
          <Segmented
            active={all ? "all" : "soon"}
            items={[
              { id: "soon", label: t("Expiring soon"), href: "/inventory/expiry" },
              { id: "all", label: t("All dated stock"), href: "/inventory/expiry?show=all" },
            ]}
          />
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Stat emphasis label={t("Expired")} value={String(expired.length)} sub={t("Worth {amount}", { amount: fmt.money(sum(expired)) })} />
        <Stat label={t("Expiring soon")} value={String(soon.length)} sub={t("Worth {amount}", { amount: fmt.money(sum(soon)) })} />
      </div>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title={all ? t("No dated stock") : t("Nothing expiring soon")}
            description={t("Enter expiry dates when you receive deliveries, or give stock items a shelf life so dates fill in by themselves.")}
          />
        </Card>
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Item")}</th>
              <th className={th}>{t("Expires")}</th>
              <th className={`${th} text-right`}>{t("Left")}</th>
              <th className={`${th} text-right`}>{t("Value")}</th>
              <th className={th}>{t("Received")}</th>
              {canEdit ? <th className={th} /> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={tbodyRow}>
                <td className={`${td} font-medium`}>{r.itemName}</td>
                <td className={td}>
                  <span className="whitespace-nowrap">{fmt.calendarDate(r.expiresOn)}</span>
                  <span className="ml-2">
                    <Badge tone={r.status === "expired" ? "bad" : r.status === "soon" ? "warn" : "neutral"}>{when(r.daysLeft)}</Badge>
                  </span>
                </td>
                <td className={`${td} num text-right`}>
                  {fmt.number(r.left, 3)} {r.unit}
                </td>
                <td className={`${td} num text-right`}>{fmt.money(r.value)}</td>
                <td className={`${td} text-[13px] text-muted`}>
                  {fmt.date(r.receivedAt)}
                  {r.supplier ? ` · ${r.supplier}` : ""}
                </td>
                {canEdit ? (
                  <td className={`${td} text-right`}>
                    <BatchActions batchId={r.id} label={`${fmt.number(r.left, 3)} ${r.unit} ${r.itemName}`} value={fmt.money(r.value)} />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}
