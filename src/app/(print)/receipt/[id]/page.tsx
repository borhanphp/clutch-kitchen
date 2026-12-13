import { notFound } from "next/navigation";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { enumLabel, makeFormatter } from "@/lib/format";
import { PrintButton } from "./print-button";
import { getT, titled } from "@/lib/i18n-server";
import { isMultiBranch } from "@/lib/branch";
import { orderRef } from "@/lib/order-ref";

export const generateMetadata = titled("Receipt");

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("orders:view");
  const { id } = await params;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      // Cancelled lines were never charged, so they are left off the bill.
      items: { where: { voidedAt: null }, include: { modifiers: true, components: { orderBy: { sortOrder: "asc" }, select: { name: true, quantity: true, extraPrice: true } } } },
      payments: true,
      createdBy: { select: { name: true } },
      customer: { select: { name: true, points: true } },
      loyalty: { select: { type: true, points: true } },
      refunds: { orderBy: { createdAt: "asc" }, select: { id: true, amount: true, method: true, createdAt: true } },
      branch: { select: { name: true, code: true, address: true, phone: true, receiptFooter: true } },
    },
  });
  if (!order) notFound();
  const multi = await isMultiBranch();
  // A branch's own address and phone replace the restaurant's.
  const address = order.branch.address ?? settings.address;
  const phone = order.branch.phone ?? settings.phone;
  const earned = order.loyalty.filter((e) => e.type === "EARN").reduce((s, e) => s + e.points, 0);

  return (
    <div className="min-h-screen bg-sunken py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex w-[80mm] justify-end">
        <PrintButton />
      </div>
      <article className="mx-auto w-[80mm] bg-white px-5 py-6 font-mono text-[12px] leading-relaxed text-black shadow-pop print:w-full print:px-0 print:shadow-none">
        <header className="text-center">
          <h1 className="text-[15px] font-bold">{settings.restaurantName}</h1>
          {multi ? <p className="font-bold">{order.branch.name}</p> : null}
          {address ? <p>{address}</p> : null}
          {phone ? <p>{phone}</p> : null}
        </header>

        <div className="my-3 border-y border-dashed border-black py-2">
          <p className="flex justify-between">
            <span>{t("Order {ref}", { ref: orderRef(order.orderNumber, multi ? order.branch.code : null) })}</span>
            <span>{t(enumLabel(order.orderType))}</span>
          </p>
          <p>{fmt.dateTime(order.createdAt)}</p>
          {order.tableNumber ? <p>{t("Table {n}", { n: order.tableNumber })}</p> : null}
          {order.createdBy ? <p>{t("Served by {name}", { name: order.createdBy.name })}</p> : null}
          {order.customer?.name ? <p>{t("Customer: {name}", { name: order.customer.name })}</p> : null}
          {order.source === "STOREFRONT" ? (
            <>
              <p>{t("Online order")}</p>
              {order.contactName ? <p>{order.contactName}{order.contactPhone ? ` · ${order.contactPhone}` : ""}</p> : null}
              {order.deliveryAddress ? <p>{order.deliveryAddress}</p> : null}
            </>
          ) : null}
          {order.status === "VOIDED" ? <p className="mt-1 text-center font-bold">*** {t("VOIDED")} ***</p> : null}
          {order.status === "OPEN" ? <p className="mt-1 text-center font-bold">*** {t("BILL · NOT PAID")} ***</p> : null}
        </div>

        <table className="w-full">
          <tbody>
            {order.items.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="pr-2">{i.quantity}</td>
                <td className="w-full">
                  {i.name}
                  {i.specialName ? <div className="text-[11px]">{"  "}{i.specialName}</div> : null}
                  {i.components.map((c, idx) => (
                    <div key={`c${idx}`} className="text-[11px]">
                      {"  "}
                      {c.quantity > 1 ? `${c.quantity}× ` : ""}
                      {c.name}
                      {Number(c.extraPrice) ? ` +${fmt.money(Number(c.extraPrice))}` : ""}
                    </div>
                  ))}
                  {i.modifiers.map((m) => (
                    <div key={m.id} className="text-[11px]">
                      {"  "}
                      {m.kind === "REMOVE" ? "- " : "+ "}
                      {m.name}
                      {Number(m.price) ? ` ${fmt.money(Number(m.price))}` : ""}
                    </div>
                  ))}
                  {i.note ? <div className="text-[11px]">  * {i.note}</div> : null}
                </td>
                <td className="whitespace-nowrap pl-2 text-right">{fmt.money(Number(i.lineTotal))}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-3 space-y-0.5 border-t border-dashed border-black pt-2">
          <Row label={t("Subtotal")} value={fmt.money(Number(order.subtotal))} />
          {Number(order.discount) > 0 ? <Row label={t("Discount")} value={`-${fmt.money(Number(order.discount))}`} /> : null}
          <Row label={t("Tax ({pct}%)", { pct: +(settings.taxRate * 100).toFixed(3) })} value={fmt.money(Number(order.tax))} />
          {Number(order.tip) > 0 ? <Row label={t("Tip")} value={fmt.money(Number(order.tip))} /> : null}
          <div className="flex justify-between pt-1 text-[14px] font-bold">
            <dt>{t("TOTAL")}</dt>
            <dd>{fmt.money(Number(order.total))}</dd>
          </div>
        </dl>

        <dl className="mt-2 space-y-0.5 border-t border-dashed border-black pt-2">
          {order.payments.map((p) => (
            <Row key={p.id} label={t(enumLabel(p.method))} value={fmt.money(Number(p.amount))} />
          ))}
          {order.amountTendered != null ? (
            <>
              <Row label={t("Cash received")} value={fmt.money(Number(order.amountTendered))} />
              <Row label={t("Change")} value={fmt.money(Number(order.changeDue ?? 0))} />
            </>
          ) : null}
        </dl>

        {order.refunds.length ? (
          <dl className="mt-2 space-y-0.5 border-t border-dashed border-black pt-2">
            {order.refunds.map((r) => (
              <Row
                key={r.id}
                label={t("Refund {date} ({method})", { date: fmt.dateTime(r.createdAt), method: t(enumLabel(r.method)) })}
                value={`-${fmt.money(Number(r.amount))}`}
              />
            ))}
            <Row label={t("Kept")} value={fmt.money(Number(order.total) - Number(order.refunded))} />
          </dl>
        ) : null}

        {order.customer && earned > 0 && order.status === "COMPLETED" ? (
          <p className="mt-2 border-t border-dashed border-black pt-2 text-center">
            {t("Points earned: {n} · Balance: {balance}", { n: earned, balance: order.customer.points })}
          </p>
        ) : null}

        <footer className="mt-4 border-t border-dashed border-black pt-3 text-center">
          <p>{settings.receiptFooter || t("Thank you for dining with us!")}</p>
          {order.branch.receiptFooter ? <p className="mt-1">{order.branch.receiptFooter}</p> : null}
        </footer>
      </article>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
