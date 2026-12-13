import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { enumLabel, makeFormatter } from "@/lib/format";
import { Badge, ButtonLink, Card, CardHeader, PageHeader, Stat, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";
import { round2 } from "@/lib/pricing";
import { CustomerActions, PointsAdjust } from "./customer-actions";
import { pointsValue } from "@/lib/loyalty-math";
import { loyaltyRules } from "@/lib/loyalty";

export const generateMetadata = titled("Customer");

export const dynamic = "force-dynamic";

const LOYALTY_LABEL = {
  EARN: "Earned",
  REDEEM: "Used",
  REVERSAL: "Order voided",
  ADJUST: "Adjusted",
} as const;

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability("orders:view");
  const { id } = await params;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const rules = loyaltyRules(settings);
  const t = await getT();

  const customer = await prisma.customer.findUnique({ where: { id } });
  if (!customer) notFound();
  const paid = { customerId: id, status: "COMPLETED" as const };
  const [stats, first, favourites, recent, ledger] = await Promise.all([
    prisma.order.aggregate({ where: paid, _count: { _all: true }, _sum: { total: true, refunded: true }, _max: { paidAt: true } }),
    prisma.order.findFirst({ where: paid, orderBy: { paidAt: "asc" }, select: { paidAt: true } }),
    prisma.orderItem.groupBy({
      by: ["name"],
      where: { voidedAt: null, order: paid },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: 6,
    }),
    prisma.order.findMany({
      where: { customerId: id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, orderNumber: true, status: true, orderType: true, total: true, createdAt: true, _count: { select: { items: true } } },
    }),
    prisma.loyaltyEntry.findMany({
      where: { customerId: id },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { order: { select: { id: true, orderNumber: true } }, user: { select: { name: true } } },
    }),
  ]);
  const visits = stats._count._all;
  const spent = Number(stats._sum.total ?? 0) - Number(stats._sum.refunded ?? 0);

  return (
    <div className="max-w-5xl">
      <ButtonLink href="/customers" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Customers")}
      </ButtonLink>
      <PageHeader
        eyebrow={t("Customer")}
        title={customer.name ?? customer.phone}
        description={[customer.name ? customer.phone : null, customer.email, t("since {date}", { date: fmt.date(customer.createdAt) })].filter(Boolean).join(" · ")}
        actions={
          <CustomerActions
            canDelete={can(session.user.role, "orders:void")}
            canEdit={can(session.user.role, "pos")}
            customer={{
              id: customer.id,
              name: customer.name ?? "",
              phone: customer.phone,
              email: customer.email ?? "",
              address: customer.address ?? "",
              note: customer.note ?? "",
            }}
          />
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat emphasis label={t("Visits")} value={String(visits)} sub={first?.paidAt ? t("First {date}", { date: fmt.date(first.paidAt) }) : t("No paid orders yet")} />
        <Stat label={t("Spent")} value={fmt.money(spent)} />
        <Stat label={t("Average bill")} value={fmt.money(visits ? round2(spent / visits) : 0)} />
        <Stat label={t("Last visit")} value={stats._max.paidAt ? fmt.date(stats._max.paidAt) : "—"} />
      </div>

      {rules.enabled || customer.points !== 0 || ledger.length ? (
        <section className="mb-4">
          <CardHeader
            title={t("Loyalty points")}
            description={t(customer.points === 1 ? "{n} point, worth {amount}" : "{n} points, worth {amount}", { n: customer.points, amount: fmt.money(pointsValue(Math.max(customer.points, 0), rules)) })}
            action={can(session.user.role, "reports:full") ? <PointsAdjust customerId={customer.id} balance={customer.points} /> : null}
          />
          {ledger.length ? (
            <TableWrap>
              <thead>
                <tr className={theadRow}>
                  <th className={th}>{t("Date")}</th>
                  <th className={th}>{t("Details")}</th>
                  <th className={`${th} text-right`}>{t("Points")}</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((e) => (
                  <tr key={e.id} className={tbodyRow}>
                    <td className={`${td} whitespace-nowrap text-muted`}>{fmt.dateTime(e.createdAt)}</td>
                    <td className={td}>
                      {t(LOYALTY_LABEL[e.type])}
                      {e.order ? (
                        <Link href={`/orders/${e.order.id}`} className="ml-2 text-[12.5px] text-muted hover:underline">
                          #{e.order.orderNumber}
                        </Link>
                      ) : null}
                      {e.type === "ADJUST" && e.note ? <span className="ml-2 text-[12.5px] text-muted">{e.note}</span> : null}
                      {e.type === "ADJUST" && e.user ? <span className="ml-1 text-[12.5px] text-faint">· {e.user.name}</span> : null}
                    </td>
                    <td className={`${td} num text-right font-medium ${e.points < 0 ? "text-bad" : "text-good"}`}>
                      {e.points > 0 ? "+" : ""}
                      {e.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          ) : (
            <Card>
              <p className="text-sm text-muted">{t("No points yet. They are earned on paid orders.")}</p>
            </Card>
          )}
        </section>
      ) : null}

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("Usual order")} description={t("What they order most.")} />
          {favourites.length ? (
            <ul className="space-y-1.5 text-sm">
              {favourites.map((f) => (
                <li key={f.name} className="flex justify-between">
                  <span>{f.name}</span>
                  <span className="num text-muted">× {f._sum.quantity ?? 0}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t("Nothing yet.")}</p>
          )}
        </Card>
        <Card>
          <CardHeader title={t("Details")} />
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-muted">{t("Address")}</dt>
              <dd className="whitespace-pre-line">{customer.address ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted">{t("Note")}</dt>
              <dd className="whitespace-pre-line">{customer.note ?? "—"}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <CardHeader
        title={t("Orders")}
        action={
          recent.length ? (
            <Link href={`/orders?customer=${customer.id}`} className="text-[13px] text-ember-600 hover:underline">
              {t("All orders")} →
            </Link>
          ) : null
        }
      />
      {recent.length ? (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Order")}</th>
              <th className={th}>{t("Date")}</th>
              <th className={th}>{t("Type")}</th>
              <th className={th}>{t("Status")}</th>
              <th className={`${th} text-right`}>{t("Total")}</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((o) => (
              <tr key={o.id} className={tbodyRow}>
                <td className={td}>
                  <Link href={`/orders/${o.id}`} className="num font-medium hover:underline">
                    #{o.orderNumber}
                  </Link>
                  <span className="ml-2 text-[12px] text-muted">{t(o._count.items === 1 ? "{n} item" : "{n} items", { n: o._count.items })}</span>
                </td>
                <td className={`${td} text-muted`}>{fmt.dateTime(o.createdAt)}</td>
                <td className={td}>{t(enumLabel(o.orderType))}</td>
                <td className={td}>
                  {o.status === "VOIDED" ? (
                    <Badge tone="bad">{t("Voided")}</Badge>
                  ) : o.status === "OPEN" ? (
                    <Badge tone="warn">{t("Open tab")}</Badge>
                  ) : (
                    <Badge tone="good">{t("Paid")}</Badge>
                  )}
                </td>
                <td className={`${td} num text-right`}>{fmt.money(Number(o.total))}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : (
        <Card>
          <p className="text-sm text-muted">{t("No orders yet.")}</p>
        </Card>
      )}
    </div>
  );
}
