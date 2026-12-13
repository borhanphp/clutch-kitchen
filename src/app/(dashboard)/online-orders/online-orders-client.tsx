"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bike, Check, Phone, ShoppingBag, Store, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useT } from "@/components/i18n-provider";
import { useToast } from "@/components/toast";
import { Modal } from "@/components/modal";
import { Badge, Button, ButtonLink, EmptyState, Field, Input, PageHeader } from "@/components/ui";
import { api } from "@/lib/client-api";
import { enumLabel } from "@/lib/format";

type Order = {
  id: string;
  orderNumber: number;
  status: "OPEN" | "COMPLETED" | "VOIDED";
  kitchenStatus: string;
  orderType: string;
  contactName: string | null;
  contactPhone: string | null;
  deliveryAddress: string | null;
  note: string | null;
  total: number;
  deliveryFee: number;
  acceptedAt: string | null;
  voidReason: string | null;
  createdAt: string;
  items: { name: string; quantity: number; modifiers: { name: string; kind: string }[] }[];
};

const REFRESH_MS = 15_000;

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // No sound before the page has been clicked once; the badge still shows.
  }
}

export function OnlineOrdersClient({ orders, enabled }: { orders: Order[]; enabled: boolean }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { fmt } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Order | null>(null);
  const [reason, setReason] = useState("");
  const pending = orders.filter((o) => o.status === "OPEN" && !o.acceptedAt);
  const active = orders.filter((o) => o.status === "OPEN" && o.acceptedAt);
  const done = orders.filter((o) => o.status !== "OPEN");
  const seen = useRef(new Set(pending.map((o) => o.id)));

  useEffect(() => {
    const id = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(id);
  }, [router]);
  useEffect(() => {
    const fresh = pending.filter((o) => !seen.current.has(o.id));
    if (fresh.length) beep();
    for (const o of pending) seen.current.add(o.id);
  }, [pending]);

  async function act(o: Order, body: object, ok: string) {
    setBusy(o.id);
    const res = await api(`/api/online-orders/${o.id}`, { method: "PATCH", body });
    setBusy(null);
    if (!res.ok) return toast.error(res.error);
    toast.success(ok);
    router.refresh();
    return true;
  }

  const card = (o: Order) => (
    <li key={o.id} className="rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="num text-[15px] font-semibold">#{o.orderNumber}</span>
        <Badge tone={o.orderType === "DELIVERY" ? "info" : "neutral"} icon={o.orderType === "DELIVERY" ? Bike : ShoppingBag}>
          {o.orderType === "DELIVERY" ? t("Delivery") : t("Pickup")}
        </Badge>
        {o.status === "VOIDED" ? <Badge tone="bad">{t("Rejected")}</Badge> : o.status === "COMPLETED" ? <Badge tone="good">{t("Paid")}</Badge> : o.acceptedAt ? <Badge tone="accent">{t(enumLabel(o.kitchenStatus))}</Badge> : null}
        <span className="ml-auto text-[12.5px] text-muted">{fmt.time(o.createdAt)}</span>
      </div>
      <p className="mt-2 text-[13.5px] font-medium">
        {o.contactName}{" "}
        {o.contactPhone ? (
          <a href={`tel:${o.contactPhone}`} className="ml-1 inline-flex items-center gap-1 text-ember-600 hover:underline">
            <Phone className="size-3.5" aria-hidden />
            {o.contactPhone}
          </a>
        ) : null}
      </p>
      {o.deliveryAddress ? <p className="text-[13px] text-ink-2">{o.deliveryAddress}</p> : null}
      <ul className="mt-2 space-y-0.5 text-[13px]">
        {o.items.map((i, n) => (
          <li key={n}>
            <span className="num font-medium">{i.quantity}×</span> {i.name}
            {i.modifiers.length ? <span className="text-muted"> · {i.modifiers.map((m) => (m.kind === "REMOVE" ? t("No {name}", { name: m.name }) : m.name)).join(", ")}</span> : null}
          </li>
        ))}
      </ul>
      {o.note ? <p className="mt-1 rounded-lg bg-warn-bg px-2 py-1 text-[12.5px] text-warn">{o.note}</p> : null}
      {o.voidReason ? <p className="mt-1 text-[12.5px] text-bad">{o.voidReason}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="num mr-auto font-semibold">
          {fmt.money(o.total)}
          {o.deliveryFee ? <span className="ml-1 text-[12px] font-normal text-muted">{t("incl. {fee} delivery", { fee: fmt.money(o.deliveryFee) })}</span> : null}
        </span>
        {o.status === "OPEN" && !o.acceptedAt ? (
          <>
            <Button size="sm" variant="secondary" icon={X} disabled={busy === o.id} onClick={() => setRejecting(o)}>
              {t("Reject")}
            </Button>
            <Button size="sm" icon={Check} disabled={busy === o.id} onClick={() => act(o, { action: "accept" }, t("Order #{n} sent to the kitchen", { n: o.orderNumber }))}>
              {t("Accept")}
            </Button>
          </>
        ) : o.status === "OPEN" ? (
          <ButtonLink size="sm" href={`/pos?order=${o.id}`}>
            {t("Take payment")}
          </ButtonLink>
        ) : null}
      </div>
    </li>
  );

  return (
    <div>
      <PageHeader
        title={t("Online orders")}
        description={enabled ? t("Orders from your website. Accept to send them to the kitchen; take payment on delivery or pickup.") : t("Online ordering is switched off. Turn it on in Settings.")}
        actions={pending.length ? <Badge tone="warn">{t("{n} waiting", { n: pending.length })}</Badge> : null}
      />
      {orders.length === 0 ? (
        <EmptyState icon={Store} title={t("No online orders yet")} description={t("New orders appear here by themselves, with a sound.")} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {[
            [t("Waiting for you"), pending],
            [t("In progress"), active],
            [t("Last 24 hours"), done],
          ].map(([title, list]) => (
            <section key={title as string}>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">
                {title as string} · {(list as Order[]).length}
              </h2>
              <ul className="space-y-3">{(list as Order[]).map(card)}</ul>
            </section>
          ))}
        </div>
      )}
      {rejecting ? (
        <Modal open onClose={() => setRejecting(null)} title={t("Reject order #{n}?", { n: rejecting.orderNumber })} size="sm">
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act(rejecting, { action: "reject", reason }, t("Order #{n} rejected", { n: rejecting.orderNumber }))) {
                setRejecting(null);
                setReason("");
              }
            }}
          >
            <Field label={t("Reason (the guest sees this)")}>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={200} placeholder={t("e.g. We are closing early today")} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRejecting(null)}>
                {t("Cancel")}
              </Button>
              <Button type="submit" variant="danger">
                {t("Reject order")}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
