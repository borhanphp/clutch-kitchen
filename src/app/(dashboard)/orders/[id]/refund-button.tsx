"use client";

import { useState } from "react";
import { Minus, Plus, Undo2 } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button, Field, Input, TextArea } from "@/components/ui";
import { useToast } from "@/components/toast";
import { useApp } from "@/components/app-context";
import { useT } from "@/components/i18n-provider";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import { refundable, suggestRefund, type RefundOrder } from "@/lib/refund-math";

type Method = "CASH" | "CARD" | "MOBILE" | "OTHER";
type RefundItem = { id: string; name: string; unitPrice: number; left: number };

const METHODS: { id: Method; label: string }[] = [
  { id: "CASH", label: "Cash" },
  { id: "CARD", label: "Card" },
  { id: "MOBILE", label: "Mobile" },
  { id: "OTHER", label: "Other" },
];

export function RefundButton({
  orderId,
  orderNumber,
  order,
  items,
  defaultMethod,
  methodLeft,
  hasStock,
}: {
  orderId: string;
  orderNumber: number;
  order: RefundOrder;
  items: RefundItem[];
  defaultMethod: Method;
  /** What can still be paid back by each method: what was paid that way, less earlier refunds that way. */
  methodLeft: Record<Method, number>;
  hasStock: boolean;
}) {
  const toast = useToast();
  const { fmt } = useApp();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  // The amount follows the items picked until the cashier types their own.
  const [typed, setTyped] = useState<string | null>(null);
  const [method, setMethod] = useState<Method>(defaultMethod);
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(false);
  const [busy, setBusy] = useState(false);

  const max = refundable(order);
  const picks = items.filter((i) => (qty[i.id] ?? 0) > 0).map((i) => ({ ...i, quantity: qty[i.id] }));
  const suggested = suggestRefund(order, picks);
  const amount = typed !== null ? Number(typed) || 0 : suggested;
  // No more back by a method than came in that way (cash especially: the drawer has to add up).
  const methodMax = Math.min(max, methodLeft[method]);
  const tooMuch = amount > methodMax + 0.004;
  const methodLabel = t(METHODS.find((m) => m.id === method)!.label);
  const invalid = !(amount > 0) || tooMuch || reason.trim().length < 3;

  function reset() {
    setQty({});
    setTyped(null);
    setMethod(defaultMethod);
    setReason("");
    setRestock(false);
  }

  const bump = (id: string, delta: number, left: number) =>
    setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(left, (q[id] ?? 0) + delta)) }));

  async function submit() {
    if (invalid) return;
    setBusy(true);
    const res = await api<{ pointsBack: number }>(`/api/orders/${orderId}/refund`, {
      body: {
        lines: picks.map((p) => ({ orderItemId: p.id, quantity: p.quantity })),
        amount: Math.round(amount * 100) / 100,
        method,
        reason,
        restock: restock && picks.length > 0,
      },
      refresh: true,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(
      res.data.pointsBack
        ? t(res.data.pointsBack === 1 ? "Refunded {amount} · {n} point taken back" : "Refunded {amount} · {n} points taken back", { amount: fmt.money(amount), n: res.data.pointsBack })
        : t("Refunded {amount}", { amount: fmt.money(amount) }),
    );
    setOpen(false);
    reset();
  }

  return (
    <>
      <Button variant="secondary" icon={Undo2} onClick={() => setOpen(true)}>
        {t("Refund")}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t("Refund on order #{n}", { n: orderNumber })}
        description={t("Up to {amount} can still be refunded.", { amount: fmt.money(max) })}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t("Cancel")}
            </Button>
            <Button variant="danger" disabled={busy || invalid} onClick={submit}>
              {busy ? t("Saving…") : t("Refund {amount}", { amount: fmt.money(amount) })}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {items.some((i) => i.left > 0) ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[13px] font-medium text-ink-2">{t("Items handed back")}</p>
                <button
                  type="button"
                  className="text-[12.5px] text-ember-600 hover:underline"
                  onClick={() => setQty(Object.fromEntries(items.map((i) => [i.id, i.left])))}
                >
                  {t("All items")}
                </button>
              </div>
              <ul className="divide-y divide-line rounded-lg border border-line">
                {items
                  .filter((i) => i.left > 0)
                  .map((i) => {
                    const n = qty[i.id] ?? 0;
                    return (
                      <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{i.name}</p>
                          <p className="num text-[12px] text-muted">
                            {fmt.money(i.unitPrice)} · {t("{n} can be refunded", { n: i.left })}
                          </p>
                        </div>
                        <button type="button" onClick={() => bump(i.id, -1, i.left)} className="rounded-md border border-line p-1.5 hover:bg-sunken" aria-label={t("Decrease")}>
                          <Minus className="size-3.5" />
                        </button>
                        <span className={cn("num w-6 text-center", n ? "font-semibold" : "text-faint")}>{n}</span>
                        <button type="button" onClick={() => bump(i.id, 1, i.left)} className="rounded-md border border-line p-1.5 hover:bg-sunken" aria-label={t("Increase")}>
                          <Plus className="size-3.5" />
                        </button>
                      </li>
                    );
                  })}
              </ul>
              <p className="mt-1 text-[12px] text-muted">{t("Leave all at 0 to refund an amount only, e.g. for an overcharge.")}</p>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label={t("Amount to refund")}
              hint={
                tooMuch
                  ? methodLeft[method] < max
                    ? t("Only {amount} was paid by {method}.", { amount: fmt.money(methodLeft[method]), method: methodLabel })
                    : t("At most {amount}.", { amount: fmt.money(max) })
                  : picks.length
                    ? t("Suggested {amount}: their share of the bill after discount, with tax.", { amount: fmt.money(suggested) })
                    : undefined
              }
            >
              <Input
                type="number"
                min="0.01"
                step="0.01"
                max={methodMax}
                value={typed ?? (suggested ? suggested.toFixed(2) : "")}
                onChange={(e) => setTyped(e.target.value)}
                className={cn("num", tooMuch && "border-bad")}
              />
            </Field>
            <Field label={t("Paid back by")} hint={method === "CASH" ? t("Taken out of your cash drawer.") : undefined}>
              <div className="grid grid-cols-4 rounded-lg bg-sunken p-0.5">
                {METHODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMethod(m.id)}
                    disabled={methodLeft[m.id] <= 0}
                    title={methodLeft[m.id] <= 0 ? t("Nothing was paid this way") : undefined}
                    className={cn(
                      "rounded-md py-1.5 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-40",
                      method === m.id ? "bg-surface text-ink shadow-sm" : "text-muted",
                    )}
                  >
                    {t(m.label)}
                  </button>
                ))}
              </div>
            </Field>
          </div>

          <Field label={t("Reason")} hint={t("Required. Shown in the audit log.")}>
            <TextArea rows={2} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={t("e.g. Burger was cold")} />
          </Field>

          {hasStock && picks.length ? (
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="mt-0.5 size-4 accent-ink" />
              <span>
                {t("Return ingredients to stock")}
                <span className="block text-[12.5px] text-muted">{t("Only if the food was not made, or came back untouched.")}</span>
              </span>
            </label>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
