"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  CreditCard,
  MessageSquarePlus,
  Minus,
  Percent,
  Plus,
  Printer,
  Search,
  Smartphone,
  Split,
  Trash2,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Modal } from "@/components/modal";
import { Button, buttonClass, EmptyState, Field, Input } from "@/components/ui";
import { api } from "@/lib/client-api";
import { computeTotals, settlePayments, type DiscountInput } from "@/lib/pricing";
import { cn } from "@/lib/format";
import { useT } from "@/components/i18n-provider";

type MenuItem = { id: string; name: string; price: number; description: string | null };
type Category = { id: string; name: string; items: MenuItem[] };
type Line = { uid: string; menuItemId: string; name: string; unitPrice: number; quantity: number; note: string };
type Method = "CASH" | "CARD" | "MOBILE" | "OTHER";
type PayRow = { id: string; method: Method; amount: string; tendered: string };
type OrderType = "DINE_IN" | "TAKEAWAY" | "DELIVERY";

const METHODS: { id: Method; label: string; icon: LucideIcon }[] = [
  { id: "CASH", label: "Cash", icon: Banknote },
  { id: "CARD", label: "Card", icon: CreditCard },
  { id: "MOBILE", label: "Mobile", icon: Smartphone },
  { id: "OTHER", label: "Other", icon: Wallet },
];
const ORDER_TYPES: { id: OrderType; label: string }[] = [
  { id: "DINE_IN", label: "Dine-in" },
  { id: "TAKEAWAY", label: "Takeaway" },
  { id: "DELIVERY", label: "Delivery" },
];

let uidSeq = 0;
const uid = () => `l${++uidSeq}`;

function cashSuggestions(amount: number) {
  if (amount <= 0) return [];
  const steps = [5, 10, 20, 50, 100, 500, 1000];
  const out = new Set<number>([Math.round(amount * 100) / 100]);
  for (const s of steps) {
    const v = Math.ceil(amount / s) * s;
    if (v > amount) out.add(v);
    if (out.size >= 4) break;
  }
  return [...out];
}

export function PosClient({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const toast = useToast();
  const { fmt, settings } = useApp();
  const t = useT();

  const [activeCat, setActiveCat] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [orderType, setOrderType] = useState<OrderType>("DINE_IN");
  const [table, setTable] = useState("");
  const [orderNote, setOrderNote] = useState("");
  const [discount, setDiscount] = useState<DiscountInput>(null);
  const [tip, setTip] = useState(0);
  const [split, setSplit] = useState(false);
  const [method, setMethod] = useState<Method>("CASH");
  const [tendered, setTendered] = useState("");
  const [rows, setRows] = useState<PayRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [noteFor, setNoteFor] = useState<Line | null>(null);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  const [done, setDone] = useState<{ id: string; number: number; total: number; change: number | null } | null>(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = activeCat === "all" ? categories.flatMap((c) => c.items) : categories.find((c) => c.id === activeCat)?.items ?? [];
    return q ? categories.flatMap((c) => c.items).filter((i) => i.name.toLowerCase().includes(q)) : pool;
  }, [categories, activeCat, query]);

  const totals = useMemo(
    () => computeTotals({ lines, discount, taxRate: settings.taxRate, tip }),
    [lines, discount, settings.taxRate, tip],
  );

  const payments = split
    ? rows.map((r) => ({
        method: r.method,
        amount: Number(r.amount) || 0,
        tendered: r.method === "CASH" && r.tendered ? Number(r.tendered) : undefined,
      }))
    : [{ method, amount: totals.total, tendered: method === "CASH" && tendered ? Number(tendered) : undefined }];
  const settlement = settlePayments(totals.total, payments);
  const canCharge =
    lines.length > 0 && !busy && settlement.balanced && !settlement.tenderShort && payments.every((p) => p.amount > 0);

  function add(item: MenuItem) {
    setLines((prev) => {
      const existing = prev.find((l) => l.menuItemId === item.id && !l.note);
      if (existing) return prev.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l));
      return [...prev, { uid: uid(), menuItemId: item.id, name: item.name, unitPrice: item.price, quantity: 1, note: "" }];
    });
  }

  function changeQty(u: string, delta: number) {
    setLines((prev) =>
      prev.map((l) => (l.uid === u ? { ...l, quantity: l.quantity + delta } : l)).filter((l) => l.quantity > 0),
    );
  }

  function reset() {
    setLines([]);
    setTable("");
    setOrderNote("");
    setDiscount(null);
    setTip(0);
    setSplit(false);
    setMethod("CASH");
    setTendered("");
    setRows([]);
  }

  function startSplit() {
    const half = Math.floor((totals.total / 2) * 100) / 100;
    setRows([
      { id: uid(), method: "CARD", amount: half.toFixed(2), tendered: "" },
      { id: uid(), method: "CASH", amount: (totals.total - half).toFixed(2), tendered: "" },
    ]);
    setSplit(true);
  }

  async function charge() {
    if (!canCharge) return;
    setBusy(true);
    const res = await api<{ id: string; orderNumber: number; total: string; changeDue: string | null }>("/api/orders", {
      body: {
        orderType,
        tableNumber: orderType === "DINE_IN" && table ? table : undefined,
        note: orderNote || undefined,
        items: lines.map((l) => ({ menuItemId: l.menuItemId, quantity: l.quantity, note: l.note || undefined })),
        discount,
        tip,
        payments,
      },
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      if (res.status === 409) router.refresh();
      return;
    }
    setDone({
      id: res.data.id,
      number: res.data.orderNumber,
      total: Number(res.data.total),
      change: res.data.changeDue != null ? Number(res.data.changeDue) : null,
    });
    reset();
    router.refresh();
  }

  if (categories.length === 0) {
    return (
      <EmptyState
        title={t("No items on sale")}
        description={t("Add menu items (and make sure they're enabled) before taking orders.")}
      />
    );
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      {/* Menu */}
      <section className="min-w-0">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <h1 className="text-[22px] font-semibold tracking-tight">{t("Point of sale")}</h1>
          <div className="relative sm:ml-auto sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search menu")}
              className="h-10 pl-9"
              aria-label={t("Search menu")}
            />
          </div>
        </div>

        <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {[{ id: "all", name: t("All") }, ...categories].map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setActiveCat(c.id);
                setQuery("");
              }}
              className={cn(
                "whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition",
                activeCat === c.id && !query
                  ? "border-ink bg-ink text-on-ink"
                  : "border-line bg-surface text-ink-2 hover:border-line-strong",
              )}
            >
              {c.name}
            </button>
          ))}
        </div>

        {items.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">{t("No items match “{query}”.", { query })}</p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 2xl:grid-cols-4">
            {items.map((item) => {
              const inCart = lines.filter((l) => l.menuItemId === item.id).reduce((s, l) => s + l.quantity, 0);
              return (
                <button
                  key={item.id}
                  onClick={() => add(item)}
                  className={cn(
                    "group relative flex min-h-[104px] flex-col justify-between rounded-xl border bg-surface p-3.5 text-left shadow-card transition active:scale-[0.98]",
                    inCart ? "border-ember-500 ring-1 ring-ember-500" : "border-line hover:border-line-strong",
                  )}
                >
                  <span className="text-[14px] font-medium leading-snug text-ink">{item.name}</span>
                  {item.description ? (
                    <span className="mt-1 line-clamp-1 text-[12px] text-muted">{item.description}</span>
                  ) : null}
                  <span className="num mt-2 text-[14px] font-semibold text-ink-2">{fmt.money(item.price)}</span>
                  {inCart ? (
                    <span className="num absolute right-2.5 top-2.5 grid min-w-6 place-items-center rounded-full bg-ember-500 px-1.5 text-[12px] font-semibold text-white">
                      {inCart}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Ticket */}
      <aside className="flex flex-col rounded-card border border-line bg-surface shadow-card xl:sticky xl:top-6 xl:max-h-[calc(100vh-48px)]">
        <div className="border-b border-line p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold tracking-tight">{t("Ticket")}</h2>
            {lines.length ? (
              <button onClick={reset} className="inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-bad">
                <Trash2 className="size-3.5" aria-hidden /> {t("Clear")}
              </button>
            ) : null}
          </div>
          <div className="mt-3 grid grid-cols-3 rounded-lg bg-sunken p-0.5">
            {ORDER_TYPES.map((ot) => (
              <button
                key={ot.id}
                onClick={() => setOrderType(ot.id)}
                className={cn(
                  "rounded-md py-1.5 text-[13px] font-medium",
                  orderType === ot.id ? "bg-surface text-ink shadow-sm" : "text-muted",
                )}
              >
                {t(ot.label)}
              </button>
            ))}
          </div>
          {orderType === "DINE_IN" ? (
            <Input
              value={table}
              onChange={(e) => setTable(e.target.value)}
              placeholder={t("Table number")}
              aria-label={t("Table number")}
              className="mt-2"
              maxLength={20}
            />
          ) : null}
        </div>

        <div className="min-h-[120px] flex-1 overflow-y-auto px-4 py-2">
          {lines.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">{t("Tap items to start an order.")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {lines.map((l) => (
                <li key={l.uid} className="py-2.5">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium leading-snug">{l.name}</p>
                      <p className="num text-[12.5px] text-muted">
                        {fmt.money(l.unitPrice)} × {l.quantity} = {fmt.money(l.unitPrice * l.quantity)}
                      </p>
                      {l.note ? <p className="mt-0.5 text-[12.5px] italic text-ember-700">“{l.note}”</p> : null}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setNoteFor(l)}
                        className="rounded-md p-1.5 text-faint hover:bg-sunken hover:text-ink"
                        aria-label={t("Note for {name}", { name: l.name })}
                      >
                        <MessageSquarePlus className="size-4" />
                      </button>
                      <button onClick={() => changeQty(l.uid, -1)} className="rounded-md border border-line p-1.5 hover:bg-sunken" aria-label={t("Decrease")}>
                        <Minus className="size-3.5" />
                      </button>
                      <span className="num w-6 text-center text-sm">{l.quantity}</span>
                      <button onClick={() => changeQty(l.uid, 1)} className="rounded-md border border-line p-1.5 hover:bg-sunken" aria-label={t("Increase")}>
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-line p-4">
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" icon={Percent} onClick={() => setDiscountOpen(true)} disabled={!lines.length}>
              {discount ? t("{amount} off", { amount: discount.type === "PERCENT" ? `${discount.value}%` : fmt.money(discount.value) }) : t("Discount")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setTipOpen(true)} disabled={!lines.length}>
              {tip ? t("Tip {amount}", { amount: fmt.money(tip) }) : t("Add tip")}
            </Button>
            <Button size="sm" variant="secondary" icon={MessageSquarePlus} onClick={() => setNoteFor({ uid: "order", menuItemId: "", name: "Order", unitPrice: 0, quantity: 0, note: orderNote })}>
              {orderNote ? `${t("Order note")} ✓` : t("Order note")}
            </Button>
          </div>

          <dl className="space-y-1 text-[13.5px]">
            <Row label={t("Subtotal")} value={fmt.money(totals.subtotal)} />
            {totals.discount ? <Row label={t("Discount")} value={`− ${fmt.money(totals.discount)}`} accent /> : null}
            <Row label={t("Tax ({pct}%)", { pct: +(settings.taxRate * 100).toFixed(3) })} value={fmt.money(totals.tax)} muted />
            {totals.tip ? <Row label={t("Tip")} value={fmt.money(totals.tip)} muted /> : null}
            <div className="flex items-baseline justify-between border-t border-line pt-2">
              <dt className="font-semibold">{t("Total")}</dt>
              <dd className="num text-[22px] font-semibold tracking-tight">{fmt.money(totals.total)}</dd>
            </div>
          </dl>

          {!split ? (
            <>
              <div className="mt-3 grid grid-cols-4 gap-1.5">
                {METHODS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMethod(m.id)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-lg border py-2 text-[12px] font-medium",
                      method === m.id ? "border-ink bg-ink text-on-ink" : "border-line text-ink-2 hover:border-line-strong",
                    )}
                  >
                    <m.icon className="size-4" aria-hidden />
                    {t(m.label)}
                  </button>
                ))}
              </div>
              {method === "CASH" && totals.total > 0 ? (
                <div className="mt-2.5">
                  <div className="flex gap-1.5">
                    {cashSuggestions(totals.total).map((v) => (
                      <button
                        key={v}
                        onClick={() => setTendered(v.toFixed(2))}
                        className="num flex-1 rounded-md border border-line py-1.5 text-[12.5px] hover:border-ink"
                      >
                        {fmt.money(v)}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      placeholder={t("Cash received")}
                      aria-label={t("Cash received")}
                      value={tendered}
                      onChange={(e) => setTendered(e.target.value)}
                    />
                    <div className="min-w-28 text-right text-[13px]">
                      {settlement.tenderShort ? (
                        <span className="text-bad">{t("Not enough")}</span>
                      ) : settlement.changeDue ? (
                        <>
                          <span className="text-muted">{t("Change")} </span>
                          <span className="num font-semibold">{fmt.money(settlement.changeDue)}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="mt-3 space-y-2">
              {rows.map((r, idx) => (
                <div key={r.id} className="rounded-lg border border-line p-2">
                  <div className="flex items-center gap-1.5">
                    <select
                      value={r.method}
                      onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, method: e.target.value as Method } : x)))}
                      className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[13px]"
                      aria-label={t("Payment {n} method", { n: idx + 1 })}
                    >
                      {METHODS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {t(m.label)}
                        </option>
                      ))}
                    </select>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      className="h-8"
                      value={r.amount}
                      aria-label={t("Payment {n} amount", { n: idx + 1 })}
                      onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, amount: e.target.value } : x)))}
                    />
                    <button
                      onClick={() => {
                        const others = rows.filter((x) => x.id !== r.id).reduce((s, x) => s + (Number(x.amount) || 0), 0);
                        setRows(rows.map((x) => (x.id === r.id ? { ...x, amount: Math.max(totals.total - others, 0).toFixed(2) } : x)));
                      }}
                      className="whitespace-nowrap rounded-md px-1.5 py-1 text-[12px] text-ember-600 hover:bg-ember-50"
                    >
                      {t("Rest")}
                    </button>
                    {rows.length > 1 ? (
                      <button onClick={() => setRows(rows.filter((x) => x.id !== r.id))} className="p-1 text-faint hover:text-bad" aria-label={t("Remove payment")}>
                        <X className="size-4" />
                      </button>
                    ) : null}
                  </div>
                  {r.method === "CASH" ? (
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={t("Cash received (optional)")}
                      className="mt-1.5 h-8"
                      value={r.tendered}
                      onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, tendered: e.target.value } : x)))}
                    />
                  ) : null}
                </div>
              ))}
              <div className="flex items-center justify-between text-[13px]">
                <button
                  onClick={() => setRows([...rows, { id: uid(), method: "CARD", amount: "", tendered: "" }])}
                  className="inline-flex items-center gap-1 text-ember-600 hover:underline"
                >
                  <Plus className="size-3.5" /> {t("Add payment")}
                </button>
                <span className={settlement.balanced ? "text-good" : "text-warn"}>
                  {settlement.balanced
                    ? settlement.changeDue
                      ? t("Balanced · change {amount}", { amount: fmt.money(settlement.changeDue) })
                      : t("Balanced")
                    : settlement.remaining > 0
                      ? t("{amount} left", { amount: fmt.money(settlement.remaining) })
                      : t("{amount} over", { amount: fmt.money(-settlement.remaining) })}
                </span>
              </div>
            </div>
          )}

          <div className="mt-3 flex gap-2">
            <Button
              variant="secondary"
              size="lg"
              icon={Split}
              onClick={() => (split ? (setSplit(false), setRows([])) : startSplit())}
              disabled={!lines.length}
              aria-pressed={split}
              className="px-3"
              title={t("Split payment")}
            >
              {split ? t("Single") : t("Split")}
            </Button>
            <Button variant="accent" size="lg" className="flex-1" disabled={!canCharge} onClick={charge}>
              {busy ? t("Charging…") : t("Charge {amount}", { amount: fmt.money(totals.total) })}
            </Button>
          </div>
        </div>
      </aside>

      <NoteModal
        target={noteFor}
        onClose={() => setNoteFor(null)}
        onSave={(note) => {
          if (noteFor?.uid === "order") setOrderNote(note);
          else if (noteFor) {
            setLines((prev) => {
              const target = prev.find((l) => l.uid === noteFor.uid);
              if (!target) return prev;
              // A noted unit splits from the plain line so the kitchen sees it separately.
              if (target.quantity > 1 && !target.note && note) {
                return prev.flatMap((l) =>
                  l.uid === target.uid
                    ? [{ ...l, quantity: l.quantity - 1 }, { ...l, uid: uid(), quantity: 1, note }]
                    : [l],
                );
              }
              return prev.map((l) => (l.uid === target.uid ? { ...l, note } : l));
            });
          }
          setNoteFor(null);
        }}
      />
      <DiscountModal
        key={discountOpen ? "discount-open" : "discount-closed"}
        open={discountOpen}
        initial={discount}
        subtotal={totals.subtotal}
        onClose={() => setDiscountOpen(false)}
        onSave={(d) => {
          setDiscount(d);
          setDiscountOpen(false);
        }}
      />
      <TipModal
        key={tipOpen ? "tip-open" : "tip-closed"}
        open={tipOpen}
        base={totals.taxable}
        initial={tip}
        onClose={() => setTipOpen(false)}
        onSave={(amount) => {
          setTip(amount);
          setTipOpen(false);
        }}
      />

      <Modal
        open={!!done}
        onClose={() => setDone(null)}
        title={done ? t("Order #{n} complete", { n: done.number }) : ""}
        size="sm"
        footer={
          done ? (
            <>
              <a href={`/receipt/${done.id}`} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
                <Printer className="size-4" aria-hidden /> {t("Print receipt")}
              </a>
              <Button data-autofocus onClick={() => setDone(null)}>
                {t("New order")}
              </Button>
            </>
          ) : null
        }
      >
        {done ? (
          <div className="py-2 text-center">
            <p className="text-sm text-muted">{t("Total charged")}</p>
            <p className="num text-3xl font-semibold">{fmt.money(done.total)}</p>
            {done.change ? (
              <div className="mx-auto mt-4 w-fit rounded-xl bg-good-bg px-5 py-3 text-good">
                <p className="text-[12px] font-medium uppercase tracking-wide">{t("Change due")}</p>
                <p className="num text-2xl font-semibold">{fmt.money(done.change)}</p>
              </div>
            ) : null}
            <p className="mt-4 text-[13px] text-muted">{t("The ticket has been sent to the kitchen.")}</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function Row({ label, value, muted, accent }: { label: string; value: string; muted?: boolean; accent?: boolean }) {
  return (
    <div className={cn("flex justify-between", muted && "text-muted", accent && "text-ember-700")}>
      <dt>{label}</dt>
      <dd className="num">{value}</dd>
    </div>
  );
}

function NoteModal({ target, onClose, onSave }: { target: Line | null; onClose: () => void; onSave: (n: string) => void }) {
  const t = useT();
  return (
    <Modal open={!!target} onClose={onClose} title={target?.uid === "order" ? t("Order note") : t("Note for {name}", { name: target?.name ?? "" })} size="sm">
      {target ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(String(new FormData(e.currentTarget).get("note") ?? "").trim());
          }}
        >
          <Input name="note" defaultValue={target.note} placeholder={target.uid === "order" ? t("e.g. Allergy: peanuts") : t("e.g. No onions")} maxLength={target.uid === "order" ? 500 : 200} />
          <div className="mt-4 flex justify-end gap-2">
            {target.note ? (
              <Button type="button" variant="ghost" onClick={() => onSave("")}>
                {t("Remove")}
              </Button>
            ) : null}
            <Button type="submit">{t("Save note")}</Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}

function DiscountModal({
  open,
  initial,
  subtotal,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: DiscountInput;
  subtotal: number;
  onClose: () => void;
  onSave: (d: DiscountInput) => void;
}) {
  const { fmt } = useApp();
  const t = useT();
  const [type, setType] = useState<"PERCENT" | "FIXED">(initial?.type ?? "PERCENT");
  const [value, setValue] = useState(initial ? String(initial.value) : "");
  const n = Number(value);
  const invalid = !value || n <= 0 || (type === "PERCENT" && n > 100) || (type === "FIXED" && n > subtotal);

  return (
    <Modal open={open} onClose={onClose} title={t("Apply discount")} size="sm">
      <div className="grid grid-cols-2 rounded-lg bg-sunken p-0.5">
        {(["PERCENT", "FIXED"] as const).map((kind) => (
          <button key={kind} onClick={() => setType(kind)} className={cn("rounded-md py-1.5 text-[13px] font-medium", type === kind ? "bg-surface shadow-sm" : "text-muted")}>
            {kind === "PERCENT" ? t("Percentage") : t("Fixed amount")}
          </button>
        ))}
      </div>
      {type === "PERCENT" ? (
        <div className="mt-3 flex gap-1.5">
          {[5, 10, 15, 20, 50].map((p) => (
            <button key={p} onClick={() => setValue(String(p))} className="num flex-1 rounded-md border border-line py-1.5 text-[13px] hover:border-ink">
              {p}%
            </button>
          ))}
        </div>
      ) : null}
      <Field label={type === "PERCENT" ? t("Percent off") : t("Amount off")} className="mt-3" hint={type === "FIXED" ? t("Up to {amount}", { amount: fmt.money(subtotal) }) : t("Applied before tax")}>
        <Input type="number" step="0.01" min="0" value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <div className="mt-4 flex justify-end gap-2">
        {initial ? (
          <Button variant="ghost" onClick={() => onSave(null)}>
            {t("Remove discount")}
          </Button>
        ) : null}
        <Button disabled={invalid} onClick={() => onSave({ type, value: n })}>
          {t("Apply")}
        </Button>
      </div>
    </Modal>
  );
}

function TipModal({
  open,
  base,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  base: number;
  initial: number;
  onClose: () => void;
  onSave: (t: number) => void;
}) {
  const { fmt } = useApp();
  const t = useT();
  const [custom, setCustom] = useState(initial ? String(initial) : "");
  return (
    <Modal open={open} onClose={onClose} title={t("Add tip")} description={t("Tips are tracked separately from sales.")} size="sm">
      <div className="grid grid-cols-4 gap-1.5">
        {[0, 10, 15, 20].map((p) => {
          const amt = Math.round(base * p) / 100;
          return (
            <button key={p} onClick={() => onSave(amt)} className="rounded-lg border border-line py-2 text-center hover:border-ink">
              <span className="block text-[14px] font-semibold">{p ? `${p}%` : t("None")}</span>
              <span className="num block text-[12px] text-muted">{fmt.money(amt)}</span>
            </button>
          );
        })}
      </div>
      <Field label={t("Custom amount")} className="mt-3">
        <div className="flex gap-2">
          <Input type="number" step="0.01" min="0" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <Button onClick={() => onSave(Math.max(Number(custom) || 0, 0))}>{t("Set")}</Button>
        </div>
      </Field>
    </Modal>
  );
}
