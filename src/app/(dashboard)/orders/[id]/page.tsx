import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Printer, ReceiptText } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { can } from "@/lib/permissions";
import { enumLabel, makeFormatter } from "@/lib/format";
import { Badge, ButtonLink, Card, CardHeader, PageHeader } from "@/components/ui";
import { VoidOrderButton } from "./void-button";
import { RefundButton } from "./refund-button";
import { refundOrderNumbers } from "@/lib/refunds";
import { leftByMethod, refundable } from "@/lib/refund-math";
import { getT, titled } from "@/lib/i18n-server";
import { isMultiBranch } from "@/lib/branch";
import { orderRef } from "@/lib/order-ref";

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
      items: { include: { modifiers: true, components: { orderBy: { sortOrder: "asc" }, select: { name: true, quantity: true, extraPrice: true } } } },
      payments: true,
      createdBy: { select: { name: true } },
      voidedBy: { select: { name: true } },
      customer: { select: { id: true, name: true, phone: true } },
      refunds: {
        orderBy: { createdAt: "asc" },
        include: { createdBy: { select: { name: true } }, lines: { include: { orderItem: { select: { name: true } } } } },
      },
      _count: { select: { movements: { where: { type: "SALE" } } } },
      branch: { select: { name: true, code: true } },
    },
  });
  if (!order) notFound();
  const multi = await isMultiBranch();
  const ref = orderRef(order.orderNumber, multi ? order.branch.code : null);
  const refunded = Number(order.refunded);
  const leftToRefund = order.status === "COMPLETED" ? refundable(refundOrderNumbers(order)) : 0;
  // What can still go back by each method; refunds default to the one with the most left.
  const methodLeft = leftByMethod(
    order.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
    order.refunds.map((r) => ({ method: r.method, amount: Number(r.amount) })),
  );
  const refundMethods = { CASH: methodLeft.CASH ?? 0, CARD: methodLeft.CARD ?? 0, MOBILE: methodLeft.MOBILE ?? 0, OTHER: methodLeft.OTHER ?? 0 };
  const mainMethod = (Object.keys(refundMethods) as (keyof typeof refundMethods)[]).sort((a, b) => refundMethods[b] - refundMethods[a])[0];
  const voided = order.status === "VOIDED";
  const showCost = can(session.user.role, "reports:full");
  const cogs = order.items.filter((i) => !i.voidedAt).reduce((s, i) => s + Number(i.cogs), 0);

  return (
    <div className="max-w-4xl">
      <ButtonLink href="/orders" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Orders")}
      </ButtonLink>
      <PageHeader
        title={t("Order {ref}", { ref })}
        description={
          <>
            {`${multi ? `${order.branch.name} · ` : ""}${fmt.dateTime(order.createdAt)} · ${order.createdBy?.name ?? t("Online")} · ${t(enumLabel(order.orderType))}${order.tableNumber ? ` · ${t("Table {n}", { n: order.tableNumber })}` : ""}`}
            {order.customer ? (
              <>
                {" · "}
                <Link href={`/customers/${order.customer.id}`} className="text-ember-600 hover:underline">
                  {order.customer.name ?? order.customer.phone}
                </Link>
              </>
            ) : null}
          </>
        }
        actions={
          <>
            <ButtonLink href={`/receipt/${order.id}`} target="_blank" icon={Printer}>
              {t("Receipt")}
            </ButtonLink>
            {order.status === "OPEN" && can(session.user.role, "pos") ? (
              <ButtonLink href={`/pos?order=${order.id}`} icon={ReceiptText} variant="primary">
                {t("Continue tab")}
              </ButtonLink>
            ) : null}
            {leftToRefund > 0 && can(session.user.role, "orders:void") ? (
              <RefundButton
                orderId={order.id}
                orderNumber={order.orderNumber}
                order={refundOrderNumbers(order)}
                hasStock={order._count.movements > 0}
                defaultMethod={mainMethod}
                methodLeft={refundMethods}
                items={order.items
                  .filter((i) => !i.voidedAt)
                  .map((i) => ({ id: i.id, name: i.name, unitPrice: Number(i.unitPrice), left: i.quantity - i.refundedQuantity }))}
              />
            ) : null}
            {!voided && refunded === 0 && can(session.user.role, "orders:void") ? (
              <VoidOrderButton orderId={order.id} orderNumber={order.orderNumber} hasStock={order._count.movements > 0} />
            ) : null}
          </>
        }
      />

      {order.status === "OPEN" ? (
        <div className="mb-4 rounded-card border border-warn/30 bg-warn-bg px-4 py-3 text-sm text-warn">
          <p className="font-medium">{t("Open tab: sent to the kitchen, not paid yet.")}</p>
        </div>
      ) : null}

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

      {refunded > 0 ? (
        <div className="mb-4 rounded-card border border-warn/30 bg-warn-bg px-4 py-3 text-sm text-warn">
          <p className="font-medium">
            {leftToRefund > 0
              ? t("Partly refunded: {amount} of {total}", { amount: fmt.money(refunded), total: fmt.money(Number(order.total)) })
              : t("Refunded in full ({amount})", { amount: fmt.money(refunded) })}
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
              <li key={i.id} className={`flex items-start justify-between gap-3 px-5 py-3 text-sm ${i.voidedAt ? "text-faint" : ""}`}>
                <div>
                  <p className={`font-medium ${i.voidedAt ? "line-through" : ""}`}>
                    <span className="num mr-2 text-muted">{i.quantity}×</span>
                    {i.name}
                    {i.round > 1 ? <span className="ml-2 text-[12px] font-normal text-muted">{t("Round {n}", { n: i.round })}</span> : null}
                  </p>
                  {i.voidedAt ? (
                    <p className="mt-0.5 text-[12.5px] text-bad">
                      {t("Cancelled")}
                      {i.voidReason ? `: ${i.voidReason}` : ""}
                    </p>
                  ) : null}
                  {i.refundedQuantity ? (
                    <p className="mt-0.5 text-[12.5px] font-medium text-bad">{t("{n} refunded", { n: i.refundedQuantity })}</p>
                  ) : null}
                  {i.specialName ? (
                    <p className="mt-0.5 text-[12.5px] text-ember-600">
                      {i.regularPrice != null
                        ? t("{name} price (regular {amount})", { name: i.specialName, amount: fmt.money(Number(i.regularPrice)) })
                        : i.specialName}
                    </p>
                  ) : null}
                  {i.components.length ? (
                    <p className="mt-0.5 text-[12.5px] text-muted">
                      {i.components
                        .map((c) => `${c.quantity > 1 ? `${c.quantity}× ` : ""}${c.name}${Number(c.extraPrice) ? ` (+${fmt.money(Number(c.extraPrice))})` : ""}`)
                        .join(" · ")}
                    </p>
                  ) : null}
                  {i.modifiers.length ? (
                    <p className="mt-0.5 text-[12.5px] text-ink-2">
                      {i.modifiers
                        .map((m) => `${m.name}${Number(m.price) ? ` (+${fmt.money(Number(m.price))})` : ""}`)
                        .join(" · ")}
                    </p>
                  ) : null}
                  {i.note ? <p className="mt-0.5 text-[12.5px] italic text-ember-700">“{i.note}”</p> : null}
                  {showCost ? (
                    <p className="num mt-0.5 text-[12px] text-faint">{t("Cost {amount}", { amount: fmt.money(Number(i.cogs)) })}</p>
                  ) : null}
                </div>
                <span className={`num ${i.voidedAt ? "line-through" : ""}`}>{fmt.money(Number(i.lineTotal))}</span>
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
              {refunded > 0 ? (
                <>
                  <Line label={t("Refunded")} value={`− ${fmt.money(refunded)}`} />
                  <Line label={t("Kept")} value={fmt.money(Number(order.total) - refunded)} />
                </>
              ) : null}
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
          {order.refunds.length ? (
            <Card>
              <CardHeader title={t("Refunds")} />
              <ul className="space-y-3 text-sm">
                {order.refunds.map((r) => (
                  <li key={r.id}>
                    <div className="flex justify-between gap-2">
                      <span>
                        <Badge tone="bad">{t(enumLabel(r.method))}</Badge>
                        <span className="ml-2 text-[12.5px] text-muted">{fmt.dateTime(r.createdAt)}</span>
                      </span>
                      <span className="num font-medium text-bad">− {fmt.money(Number(r.amount))}</span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-ink-2">
                      {r.lines.length ? r.lines.map((l) => `${l.quantity} × ${l.orderItem.name}`).join(", ") : t("Amount only")}
                    </p>
                    <p className="text-[12.5px] text-muted">
                      {r.reason} · {r.createdBy.name}
                      {r.restocked ? ` · ${t("Ingredients returned to stock")}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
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
