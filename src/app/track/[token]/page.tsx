import { notFound } from "next/navigation";
import { CheckCircle2, ChefHat, Phone, XCircle } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getTenant } from "@/lib/tenant";
import { getSettings } from "@/lib/settings";
import { getT } from "@/lib/i18n-server";
import { cn, makeFormatter } from "@/lib/format";
import { isMultiBranch } from "@/lib/branch";
import { orderRef } from "@/lib/order-ref";
import { AutoRefresh } from "./auto-refresh";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

// A guest's link to their online order. The token is unguessable; it is the only key to the page.
export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await getTenant()) || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) notFound();
  const order = await prisma.order.findUnique({
    where: { publicToken: token },
    select: {
      orderNumber: true,
      status: true,
      kitchenStatus: true,
      orderType: true,
      acceptedAt: true,
      voidReason: true,
      subtotal: true,
      tax: true,
      deliveryFee: true,
      total: true,
      deliveryAddress: true,
      createdAt: true,
      branch: { select: { name: true, code: true, phone: true } },
      items: { where: { voidedAt: null }, select: { name: true, quantity: true, lineTotal: true } },
    },
  });
  if (!order) notFound();
  const [settings, t, multi] = await Promise.all([getSettings(), getT(), isMultiBranch()]);
  const fmt = makeFormatter(settings);
  const phone = order.branch.phone ?? settings.phone;

  const delivery = order.orderType === "DELIVERY";
  const steps = [
    { key: "received", label: t("Order received") },
    { key: "accepted", label: t("Accepted by the restaurant") },
    { key: "cooking", label: t("Being prepared") },
    { key: "ready", label: delivery ? t("On the way") : t("Ready for pickup") },
    { key: "done", label: delivery ? t("Delivered") : t("Picked up") },
  ];
  const reached =
    order.status === "COMPLETED"
      ? 4
      : order.kitchenStatus === "READY" || order.kitchenStatus === "SERVED"
        ? 3
        : order.kitchenStatus === "PREPARING"
          ? 2
          : order.acceptedAt
            ? 1
            : 0;
  const final = order.status !== "OPEN";

  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      {final ? null : <AutoRefresh seconds={20} />}
      <div className="mb-6 flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-ember-500 text-white">
          <ChefHat className="size-5" aria-hidden />
        </div>
        <div>
          <p className="font-semibold">{settings.restaurantName}</p>
          <p className="text-[13px] text-muted">{order.branch.name}</p>
        </div>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("Order {ref}", { ref: orderRef(order.orderNumber, multi ? order.branch.code : null) })}</h1>
      <p className="text-[13px] text-muted">{fmt.dateTime(order.createdAt)}</p>

      {order.status === "VOIDED" ? (
        <div className="mt-6 flex gap-3 rounded-card bg-bad-bg p-4 text-bad">
          <XCircle className="size-5 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">{t("The restaurant could not take this order")}</p>
            {order.voidReason ? <p className="text-[13.5px]">{order.voidReason}</p> : null}
          </div>
        </div>
      ) : (
        <ol className="mt-6 space-y-3">
          {steps.map((s, i) => (
            <li key={s.key} className={cn("flex items-center gap-3 text-[14.5px]", i > reached && "text-faint")}>
              {i <= reached ? (
                <CheckCircle2 className="size-5 text-good" aria-hidden />
              ) : (
                <span className="grid size-5 place-items-center rounded-full border border-line-strong" aria-hidden />
              )}
              <span className={cn(i === reached && !final && "font-semibold")}>{s.label}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-6 rounded-card border border-line bg-surface p-4">
        <ul className="space-y-1 text-[14px]">
          {order.items.map((i, n) => (
            <li key={n} className="flex justify-between">
              <span>
                {i.quantity}× {i.name}
              </span>
              <span className="num">{fmt.money(Number(i.lineTotal))}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-2 space-y-0.5 border-t border-line pt-2 text-[13.5px]">
          {Number(order.tax) ? (
            <div className="flex justify-between text-muted">
              <dt>{t("Tax")}</dt>
              <dd className="num">{fmt.money(Number(order.tax))}</dd>
            </div>
          ) : null}
          {Number(order.deliveryFee) ? (
            <div className="flex justify-between text-muted">
              <dt>{t("Delivery")}</dt>
              <dd className="num">{fmt.money(Number(order.deliveryFee))}</dd>
            </div>
          ) : null}
          <div className="flex justify-between font-semibold">
            <dt>{order.status === "COMPLETED" ? t("Paid") : t("To pay")}</dt>
            <dd className="num">{fmt.money(Number(order.total))}</dd>
          </div>
        </dl>
        {order.deliveryAddress ? <p className="mt-2 text-[13px] text-muted">{order.deliveryAddress}</p> : null}
      </div>

      {phone ? (
        <a href={`tel:${phone}`} className="mt-4 inline-flex items-center gap-2 text-[14px] text-ember-600 hover:underline">
          <Phone className="size-4" aria-hidden /> {t("Call the restaurant: {phone}", { phone })}
        </a>
      ) : null}
    </main>
  );
}
