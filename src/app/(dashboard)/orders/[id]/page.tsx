import { notFound } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { can } from "@/lib/permissions";
import { enumLabel, makeFormatter } from "@/lib/format";
import { Badge, ButtonLink, Card, CardHeader, PageHeader } from "@/components/ui";
import { VoidOrderButton } from "./void-button";
import { getT, titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Order");

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability("orders:view");
  const { id } = await params;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: true,
      payments: true,
      createdBy: { select: { name: true } },
      voidedBy: { select: { name: true } },
      _count: { select: { movements: { where: { type: "SALE" } } } },
    },
  });
  if (!order) notFound();
  const voided = order.status === "VOIDED";
  const showCost = can(session.user.role, "reports:full");
  const cogs = order.items.reduce((s, i) => s + Number(i.cogs), 0);

  return (
    <div className="max-w-4xl">
      <ButtonLink href="/orders" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Orders")}
      </ButtonLink>
      <PageHeader
        title={t("Order #{n}", { n: order.orderNumber })}
        description={`${fmt.dateTime(order.createdAt)} · ${order.createdBy.name} · ${t(enumLabel(order.orderType))}${order.tableNumber ? ` · ${t("Table {n}", { n: order.tableNumber })}` : ""}`}
        actions={
          <>
            <ButtonLink href={`/receipt/${order.id}`} target="_blank" icon={Printer}>
              {t("Receipt")}
            </ButtonLink>
            {!voided && can(session.user.role, "orders:void") ? (
              <VoidOrderButton orderId={order.id} orderNumber={order.orderNumber} hasStock={order._count.movements > 0} />
            ) : null}
          </>
        }
      />

      {voided ? (
        <div className="mb-4 rounded-card border border-bad/25 bg-bad-bg px-4 py-3 text-sm text-bad">
          <p className="font-medium">
            {t("Voided")} {order.voidedAt ? fmt.dateTime(order.voidedAt) : ""}
            {order.voidedBy ? ` · ${t("by {name}", { name: order.voidedBy.name })}` : ""}
          </p>
          <p className="mt-0.5 text-bad/85">
            {order.voidReason}
            {order.restocked ? ` · ${t("Ingredients returned to stock")}` : ` · ${t("Stock not returned")}`}
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-[1.5fr_1fr]">
        <Card padded={false}>
          <div className="px-5 pt-5">
            <CardHeader title={t("Items")} />
          </div>
          <ul className="divide-y divide-line border-t border-line">
            {order.items.map((i) => (
              <li key={i.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium">
                    <span className="num mr-2 text-muted">{i.quantity}×</span>
                    {i.name}
                  </p>
                  {i.note ? <p className="mt-0.5 text-[12.5px] italic text-ember-700">“{i.note}”</p> : null}
                  {showCost ? (
                    <p className="num mt-0.5 text-[12px] text-faint">{t("Cost {amount}", { amount: fmt.money(Number(i.cogs)) })}</p>
                  ) : null}
                </div>
                <span className="num">{fmt.money(Number(i.lineTotal))}</span>
              </li>
            ))}
          </ul>
          {order.note ? (
            <p className="border-t border-line px-5 py-3 text-[13px] text-muted">
              <span className="font-medium text-ink-2">{t("Order note")}:</span> {order.note}
            </p>
          ) : null}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title={t("Totals")} />
            <dl className="space-y-1.5 text-sm">
              <Line label={t("Subtotal")} value={fmt.money(Number(order.subtotal))} />
              {Number(order.discount) > 0 ? (
                <Line
                  label={`${t("Discount")}${order.discountType === "PERCENT" ? ` (${Number(order.discountValue)}%)` : ""}`}
                  value={`− ${fmt.money(Number(order.discount))}`}
                />
              ) : null}
              <Line label={t("Tax")} value={fmt.money(Number(order.tax))} />
              {Number(order.tip) > 0 ? <Line label={t("Tip")} value={fmt.money(Number(order.tip))} /> : null}
              <div className="flex justify-between border-t border-line pt-2 font-semibold">
                <dt>{t("Total")}</dt>
                <dd className="num">{fmt.money(Number(order.total))}</dd>
              </div>
              {showCost ? (
                <Line label={t("Food cost")} value={fmt.money(cogs)} muted />
              ) : null}
            </dl>
          </Card>
          <Card>
            <CardHeader title={t("Payments")} />
            <ul className="space-y-1.5 text-sm">
              {order.payments.map((p) => (
                <li key={p.id} className="flex justify-between">
                  <Badge>{t(enumLabel(p.method))}</Badge>
                  <span className="num">{fmt.money(Number(p.amount))}</span>
                </li>
              ))}
            </ul>
            {order.amountTendered != null ? (
              <dl className="mt-3 space-y-1 border-t border-line pt-2 text-[13px] text-muted">
                <Line label={t("Cash received")} value={fmt.money(Number(order.amountTendered))} />
                <Line label={t("Change given")} value={fmt.money(Number(order.changeDue ?? 0))} />
              </dl>
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Line({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={`flex justify-between ${muted ? "text-muted" : ""}`}>
      <dt>{label}</dt>
      <dd className="num">{value}</dd>
    </div>
  );
}
