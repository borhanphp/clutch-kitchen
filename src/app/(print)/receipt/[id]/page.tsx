import { notFound } from "next/navigation";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { enumLabel, makeFormatter } from "@/lib/format";
import { PrintButton } from "./print-button";
import { getT, titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Receipt");

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("orders:view");
  const { id } = await params;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();
  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: true, payments: true, createdBy: { select: { name: true } } },
  });
  if (!order) notFound();

  return (
    <div className="min-h-screen bg-sunken py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex w-[80mm] justify-end">
        <PrintButton />
      </div>
      <article className="mx-auto w-[80mm] bg-white px-5 py-6 font-mono text-[12px] leading-relaxed text-black shadow-pop print:w-full print:px-0 print:shadow-none">
        <header className="text-center">
          <h1 className="text-[15px] font-bold">{settings.restaurantName}</h1>
          {settings.address ? <p>{settings.address}</p> : null}
          {settings.phone ? <p>{settings.phone}</p> : null}
        </header>

        <div className="my-3 border-y border-dashed border-black py-2">
          <p className="flex justify-between">
            <span>{t("Order #{n}", { n: order.orderNumber })}</span>
            <span>{t(enumLabel(order.orderType))}</span>
          </p>
          <p>{fmt.dateTime(order.createdAt)}</p>
          {order.tableNumber ? <p>{t("Table {n}", { n: order.tableNumber })}</p> : null}
          <p>{t("Served by {name}", { name: order.createdBy.name })}</p>
          {order.status === "VOIDED" ? <p className="mt-1 text-center font-bold">*** {t("VOIDED")} ***</p> : null}
        </div>

        <table className="w-full">
          <tbody>
            {order.items.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="pr-2">{i.quantity}</td>
                <td className="w-full">
                  {i.name}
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

        <footer className="mt-4 border-t border-dashed border-black pt-3 text-center">
          <p>{settings.receiptFooter || t("Thank you for dining with us!")}</p>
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
