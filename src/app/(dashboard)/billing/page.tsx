import { requireCapability } from "@/lib/session";
import { requireTenant } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { makeFormatter } from "@/lib/format";
import { getT, titled } from "@/lib/i18n-server";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { ReceiptText } from "lucide-react";

export const generateMetadata = titled("Billing");

// The owner's view of what they pay Clutch Kitchen. Payments are recorded by Clutch Kitchen staff.
export default async function BillingPage() {
  await requireCapability("billing");
  const [tenant, settings, t] = await Promise.all([requireTenant(), getSettings(), getT()]);
  const fmt = makeFormatter(settings);
  // Invoice is scoped to this organization by the tenant client like every other table.
  const [invoices, branches] = await Promise.all([
    prisma.invoice.findMany({ orderBy: { periodStart: "desc" }, take: 36 }),
    prisma.branch.count({ where: { active: true } }),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const unpaid = invoices.filter((i) => i.status === "ISSUED");
  const due = unpaid.reduce((s, i) => s + Number(i.total), 0);

  return (
    <div className="max-w-4xl">
      <PageHeader title={t("Billing")} description={t("Your Clutch Kitchen package and invoices. Pay by bKash or bank transfer and send us the transaction ID.")} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label={t("Package")} value={tenant.plan.charAt(0) + tenant.plan.slice(1).toLowerCase()} sub={t(branches === 1 ? "{n} open branch" : "{n} open branches", { n: branches })} />
        <Stat label={t("To pay")} value={fmt.money(due)} sub={unpaid.length ? t(unpaid.length === 1 ? "{n} unpaid invoice" : "{n} unpaid invoices", { n: unpaid.length }) : t("All paid")} />
        <Stat label={t("Account")} value={t(tenant.status === "PAST_DUE" ? "Payment overdue" : tenant.status === "TRIAL" ? "Trial" : tenant.status === "ACTIVE" ? "Active" : "Suspended")} />
      </div>
      {invoices.length === 0 ? (
        <EmptyState icon={ReceiptText} title={t("No invoices yet")} description={t("Your first invoice is issued at the end of your first paid month.")} />
      ) : (
        <Card>
          <CardHeader title={t("Invoices")} />
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>{t("Month")}</th>
                <th className={th}>{t("Details")}</th>
                <th className={`${th} text-right`}>{t("Amount")}</th>
                <th className={th}>{t("Status")}</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => {
                const dueYmd = i.dueDate.toISOString().slice(0, 10);
                const lines = [
                  [t("Package"), Number(i.planFee)],
                  [t((i.branchCount - 1) === 1 ? "{n} extra branch" : "{n} extra branches", { n: i.branchCount - 1 }), Number(i.extraBranchFee)],
                  [t("Installation"), Number(i.installFee)],
                  [t(i.onlineOrders === 1 ? "{n} online order" : "{n} online orders", { n: i.onlineOrders }), Number(i.onlineOrderFee)],
                  [t("Adjustment"), Number(i.adjustment)],
                ].filter(([, v]) => v !== 0) as [string, number][];
                return (
                  <tr key={i.id} className={tbodyRow}>
                    <td className={td}>
                      <p className="font-medium">{fmt.calendarDate(i.periodStart.toISOString().slice(0, 10))}</p>
                      <p className="num text-[12px] text-faint">{i.number}</p>
                    </td>
                    <td className={`${td} text-[12.5px] text-ink-2`}>{lines.map(([k, v]) => `${k} ${fmt.money(v)}`).join(" · ")}</td>
                    <td className={`${td} num text-right font-medium`}>{fmt.money(Number(i.total))}</td>
                    <td className={td}>
                      {i.status === "PAID" ? (
                        <Badge tone="good">{t("Paid")}</Badge>
                      ) : i.status === "VOID" ? (
                        <Badge>{t("Cancelled")}</Badge>
                      ) : dueYmd < today ? (
                        <Badge tone="bad">{t("Overdue since {date}", { date: fmt.calendarDate(dueYmd) })}</Badge>
                      ) : (
                        <Badge tone="warn">{t("Due {date}", { date: fmt.calendarDate(dueYmd) })}</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        </Card>
      )}
    </div>
  );
}
