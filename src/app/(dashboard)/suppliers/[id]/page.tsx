import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { getSettings } from "@/lib/settings";
import { cn, makeFormatter } from "@/lib/format";
import { Badge, ButtonLink, Card, CardHeader, PageHeader, Stat, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";
import { round2 } from "@/lib/pricing";
import { supplierDues } from "@/lib/supplier-dues";
import { todayYmd, ymdToDateColumn } from "@/lib/dates";
import { AccountActions, DeletePaymentButton } from "./account-actions";

export const generateMetadata = titled("Supplier account");

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const METHOD_LABEL: Record<string, string> = {
  CASH: "Cash",
  BANK: "Bank transfer",
  MOBILE: "Mobile banking",
  CHEQUE: "Cheque",
  OTHER: "Other",
};

type Entry = {
  key: string;
  at: Date;
  kind: "opening" | "delivery" | "payment";
  details: string;
  sub?: string;
  bought: number;
  paid: number;
  change: number;
  paymentId?: string;
};

export default async function SupplierAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability("suppliers");
  const { id } = await params;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();

  const supplier = await prisma.supplier.findUnique({ where: { id } });
  if (!supplier) notFound();
  const [purchases, payments, dues, shift] = await Promise.all([
    prisma.purchase.findMany({
      where: { supplierId: id },
      orderBy: { receivedAt: "asc" },
      select: { id: true, receivedAt: true, total: true, amountDue: true, reference: true, purchaseOrder: { select: { number: true } } },
    }),
    prisma.supplierPayment.findMany({
      where: { supplierId: id },
      orderBy: { paidAt: "asc" },
      include: { createdBy: { select: { name: true } } },
    }),
    supplierDues([id]),
    prisma.shift.findFirst({
      where: { openedById: session.user.id, branchId: await currentBranchId(), closedAt: null },
      select: { id: true },
    }),
  ]);
  const account = dues.get(id) ?? { owed: 0, overdue: 0, credit: 0, bills: [] };

  // Statement: every delivery and payment with the running balance owed.
  const entries: Entry[] = [];
  const opening = Number(supplier.openingBalance);
  if (opening > 0) {
    entries.push({ key: "opening", at: supplier.createdAt, kind: "opening", details: t("Opening balance"), bought: 0, paid: 0, change: opening });
  }
  for (const p of purchases) {
    const total = Number(p.total);
    const due = Number(p.amountDue);
    entries.push({
      key: p.id,
      at: p.receivedAt,
      kind: "delivery",
      details: p.reference ? t("Delivery {ref}", { ref: p.reference }) : t("Delivery"),
      sub: [p.purchaseOrder ? t("Order #{n}", { n: p.purchaseOrder.number }) : null, total - due > 0 ? t("{amount} paid on delivery", { amount: fmt.money(total - due) }) : null]
        .filter(Boolean)
        .join(" · "),
      bought: total,
      paid: round2(total - due),
      change: due,
    });
  }
  for (const p of payments) {
    const amount = Number(p.amount);
    entries.push({
      key: p.id,
      at: p.paidAt,
      kind: "payment",
      details: t("Payment · {method}", { method: t(METHOD_LABEL[p.method]) }),
      sub: [p.reference, p.note, p.cashMovementId ? t("from the till") : null, p.createdBy.name].filter(Boolean).join(" · "),
      bought: 0,
      paid: amount,
      change: -amount,
      paymentId: p.id,
    });
  }
  entries.sort((a, b) => a.at.getTime() - b.at.getTime());
  let running = 0;
  const statement = entries.map((e) => ({ ...e, balance: (running = round2(running + e.change)) })).reverse().slice(0, 200);

  const since = new Date(Date.now() - 30 * DAY);
  const bought30 = round2(purchases.filter((p) => p.receivedAt >= since).reduce((s, p) => s + Number(p.total), 0));
  const paid30 = round2(
    payments.filter((p) => p.paidAt >= since).reduce((s, p) => s + Number(p.amount), 0) +
      purchases.filter((p) => p.receivedAt >= since).reduce((s, p) => s + Number(p.total) - Number(p.amountDue), 0),
  );
  const todayUtc = ymdToDateColumn(todayYmd(settings.timezone)).getTime();

  return (
    <div className="max-w-5xl">
      <ButtonLink href="/suppliers" variant="ghost" size="sm" icon={ArrowLeft} className="no-print -ml-2 mb-3">
        {t("Suppliers")}
      </ButtonLink>
      <PageHeader
        eyebrow={t("Supplier account")}
        title={supplier.name}
        description={
          [
            supplier.contactName,
            supplier.phone,
            supplier.paymentTermsDays ? t(supplier.paymentTermsDays === 1 ? "Pays in {n} day" : "Pays in {n} days", { n: supplier.paymentTermsDays }) : t("Due on delivery"),
          ]
            .filter(Boolean)
            .join(" · ")
        }
        actions={
          <div className="no-print flex flex-wrap gap-2">
            <AccountActions
              hasShift={!!shift}
              owed={account.owed}
              supplier={{
                id: supplier.id,
                name: supplier.name,
                contactName: supplier.contactName,
                phone: supplier.phone,
                email: supplier.email,
                notes: supplier.notes,
                openingBalance: opening,
                paymentTermsDays: supplier.paymentTermsDays,
              }}
            />
          </div>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {account.owed === 0 && account.credit > 0 ? (
          <Stat emphasis label={t("In credit")} value={fmt.money(account.credit)} sub={t("Paid ahead; the next bills come off this")} />
        ) : (
          <Stat emphasis label={t("You owe")} value={fmt.money(account.owed)} sub={t(account.bills.length === 1 ? "{n} unpaid bill" : "{n} unpaid bills", { n: account.bills.length })} />
        )}
        <Stat label={t("Overdue")} value={fmt.money(account.overdue)} sub={account.overdue > 0 ? t("Past the due date") : t("Nothing overdue")} />
        <Stat label={t("Bought, last 30 days")} value={fmt.money(bought30)} />
        <Stat label={t("Paid, last 30 days")} value={fmt.money(paid30)} />
      </div>

      {account.bills.length ? (
        <section className="mb-6">
          <CardHeader title={t("Unpaid bills")} description={t("Oldest first. Payments clear them in this order.")} />
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>{t("Date")}</th>
                <th className={th}>{t("Bill")}</th>
                <th className={`${th} text-right`}>{t("On account")}</th>
                <th className={`${th} text-right`}>{t("Still owed")}</th>
                <th className={th}>{t("Due")}</th>
              </tr>
            </thead>
            <tbody>
              {account.bills.map((b) => {
                const days = Math.round((b.dueAt.getTime() - todayUtc) / DAY);
                return (
                  <tr key={b.purchaseId ?? "opening"} className={tbodyRow}>
                    <td className={`${td} text-muted`}>{fmt.date(b.date)}</td>
                    <td className={td}>{b.purchaseId ? (b.reference ? t("Delivery {ref}", { ref: b.reference }) : t("Delivery")) : t("Opening balance")}</td>
                    <td className={`${td} num text-right text-muted`}>{fmt.money(b.amount)}</td>
                    <td className={`${td} num text-right font-medium`}>{fmt.money(b.remaining)}</td>
                    <td className={td}>
                      <span className="mr-2 text-muted">{fmt.calendarDate(b.dueAt.toISOString())}</span>
                      {days < 0 ? (
                        <Badge tone="bad">{t((-days) === 1 ? "{n} day overdue" : "{n} days overdue", { n: -days })}</Badge>
                      ) : days === 0 ? (
                        <Badge tone="warn">{t("Due today")}</Badge>
                      ) : (
                        <Badge>{t(days === 1 ? "in {n} day" : "in {n} days", { n: days })}</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        </section>
      ) : null}

      <section>
        <CardHeader title={t("Statement")} description={t("Every delivery and payment, newest first.")} />
        {statement.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">{t("No deliveries or payments yet.")}</p>
          </Card>
        ) : (
          <TableWrap>
            <thead>
              <tr className={theadRow}>
                <th className={th}>{t("Date")}</th>
                <th className={th}>{t("Details")}</th>
                <th className={`${th} text-right`}>{t("Bought")}</th>
                <th className={`${th} text-right`}>{t("Paid")}</th>
                <th className={`${th} text-right`}>{t("Balance")}</th>
              </tr>
            </thead>
            <tbody>
              {statement.map((e) => (
                <tr key={e.key} className={tbodyRow}>
                  <td className={`${td} whitespace-nowrap text-muted`}>{fmt.dateTime(e.at)}</td>
                  <td className={td}>
                    <span className="font-medium">{e.details}</span>
                    {e.paymentId ? <DeletePaymentButton id={e.paymentId} label={`${fmt.money(e.paid)} · ${fmt.date(e.at)}`} /> : null}
                    {e.sub ? <p className="text-[12px] text-muted">{e.sub}</p> : null}
                  </td>
                  <td className={`${td} num text-right`}>{e.bought ? fmt.money(e.bought) : e.kind === "opening" ? fmt.money(e.change) : <span className="text-faint">–</span>}</td>
                  <td className={`${td} num text-right text-good`}>{e.paid ? fmt.money(e.paid) : <span className="text-faint">–</span>}</td>
                  <td className={cn(td, "num text-right font-medium", e.balance < 0 && "text-good")}>
                    {e.balance < 0 ? t("{amount} credit", { amount: fmt.money(-e.balance) }) : fmt.money(e.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </section>
    </div>
  );
}
