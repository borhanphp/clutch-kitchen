"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  ChefHat,
  Clock,
  CreditCard,
  MessageSquarePlus,
  Minus,
  Percent,
  Plus,
  Printer,
  ReceiptText,
  Search,
  Smartphone,
  Split,
  Trash2,
  Wallet,
  X,
  type LucideIcon,
  Gift,
} from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Button, buttonClass, EmptyState, Field, Input, Select } from "@/components/ui";
import { api } from "@/lib/client-api";
import { computeTotals, settlePayments, type DiscountInput } from "@/lib/pricing";
import { cn, enumLabel } from "@/lib/format";
import type { FloorTable, OpenTab } from "@/lib/tables";
import { addNeeds, canMake, modifierKey, unitNeeds, type ModifierDef, type RecipeLine } from "@/lib/stock-math";
import { useT } from "@/components/i18n-provider";
import { ShiftBar } from "@/components/shift-controls";
import { CustomerPicker, type PickedCustomer } from "@/components/customer-picker";
import { maxRedeemable, pointsEarned, pointsValue, type LoyaltyRules } from "@/lib/loyalty-math";
import {
  choiceKey,
  comboHasChoices,
  comboRecipe,
  defaultChoices,
  picksExtra,
  picksLabel,
  resolvePicks,
  type ComboChoice,
  type ComboPick,
  type ComboSlotDef,
} from "@/lib/combo-math";
import { activeRules, clockIn, priceNow, type PriceRuleDef } from "@/lib/price-rules";

type Option = ModifierDef & { name: string };
type MenuItem = {
  id: string;
  name: string;
  // The regular price; a running special can lower it (see priceOf).
  price: number;
  categoryId: string;
  description: string | null;
  recipe: RecipeLine[];
  modifiers: Option[];
  // Set meal parts (empty for an ordinary dish).
  slots: ComboSlotDef[];
};
type Category = { id: string; name: string; items: MenuItem[] };
type StockLevels = Record<string, { quantity: number; loss: number }>;
type Line = {
  uid: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  note: string;
  modifierIds: string[];
  modifierNames: string[];
  // Set meals: the dish picked for each part, and a label of the contents.
  choices: ComboChoice[];
  contents: string;
  // Options and set meal upgrades on top of the dish's price, and the special pricing it (if any).
  extras: number;
  special: string | null;
};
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

// Below this many portions left, the tile count turns amber so the cashier can warn the kitchen.
const LOW_PORTIONS = 5;

export function PosClient({
  categories,
  stock,
  allowNegative,
  tables,
  openTabs,
  initialOrderId,
  initialTableId,
  shift,
  requireShift,
  loyalty,
  dishRecipes,
  specials,
}: {
  categories: Category[];
  dishRecipes: Record<string, RecipeLine[]>;
  specials: PriceRuleDef[];
  stock: StockLevels | null; // null when sales do not deduct stock (manual counting mode)
  allowNegative: boolean;
  tables: FloorTable[];
  openTabs: OpenTab[];
  initialOrderId: string | null;
  initialTableId: string | null;
  shift: { id: string; openedAt: string; orders: number } | null;
  requireShift: boolean;
  loyalty: LoyaltyRules;
}) {
  const router = useRouter();
  const toast = useToast();
  const { fmt, settings, can } = useApp();
  const t = useT();
  const [picking, setPicking] = useState<MenuItem | null>(null);
  // The open tab being added to or settled; everything in `lines` is not yet sent to the kitchen.
  const [tabId, setTabId] = useState<string | null>(() =>
    initialOrderId && openTabs.some((o) => o.id === initialOrderId) ? initialOrderId : null,
  );
  const tab = openTabs.find((o) => o.id === tabId) ?? null;
  const [tableId, setTableId] = useState<string>(() =>
    initialTableId && tables.some((tb) => tb.id === initialTableId && !tb.tab) ? initialTableId : "",
  );
  const [tabsOpen, setTabsOpen] = useState(false);
  const [cancelling, setCancelling] = useState<OpenTab["items"][number] | null>(null);
  const sentLines = useMemo(() => (tab ? tab.items.filter((i) => !i.voided) : []), [tab]);

  // Drop the ?order= / ?table= hand-off from the floor plan once read, so a reload starts clean.
  // (A plain history update: a router navigation would re-render the page and lose this state.)
  useEffect(() => {
    if (initialOrderId || initialTableId) window.history.replaceState(null, "", "/pos");
  }, [initialOrderId, initialTableId]);

  // The tab was paid or voided on another till. Checked only when fresh tab data arrives: a tab this
  // till has just opened is not in the list until the page refreshes.
  const tabIdRef = useRef(tabId);
  tabIdRef.current = tabId;
  useEffect(() => {
    const id = tabIdRef.current;
    if (id && !openTabs.some((o) => o.id === id)) {
      setTabId(null);
      toast.error(t("That tab was closed on another till."));
    }
  }, [openTabs, toast, t]);

  // Stock levels come from the server; pick up other tills' sales when the tab regains focus.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  const itemById = useMemo(() => new Map(categories.flatMap((c) => c.items).map((i) => [i.id, i])), [categories]);

  // Specials run on the restaurant's clock; re-check every 30 seconds so prices switch on their own.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!specials.length) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [specials.length]);
  const running = useMemo(() => activeRules(specials, clockIn(settings.timezone, new Date(now))), [specials, settings.timezone, now]);
  const runningKey = running.map((r) => r.id).join("|");
  const priceOf = useCallback((item: MenuItem) => priceNow(item, running), [running]);
  const round = (n: number) => Math.round(n * 100) / 100;
  const needsOf = useCallback(
    (menuItemId: string, modifierIds: string[], choices: ComboChoice[]) => {
      const item = itemById.get(menuItemId);
      if (!item || !stock) return new Map<string, number>();
      const mods = item.modifiers.filter((m) => modifierIds.includes(m.id));
      const picks = resolvePicks(item.slots, choices).filter((p): p is ComboPick => !!p);
      const recipe = comboRecipe(item.recipe, picks, (id) => dishRecipes[id] ?? []);
      return unitNeeds(recipe, mods, (id) => stock[id]?.loss ?? 0);
    },
    [itemById, stock, dishRecipes],
  );

  const [activeCat, setActiveCat] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [orderType, setOrderType] = useState<OrderType>("DINE_IN");
  const [table, setTable] = useState("");
  const [orderNote, setOrderNote] = useState("");
  // The guest picked on this ticket; a tab that already has one keeps its own.
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [pointsOpen, setPointsOpen] = useState(false);
  const [discount, setDiscount] = useState<DiscountInput>(null);
  const [tip, setTip] = useState(0);
  const [split, setSplit] = useState(false);
  const [method, setMethod] = useState<Method>("CASH");
  const [tendered, setTendered] = useState("");
  const [rows, setRows] = useState<PayRow[]>([]);
  // Which action is in flight: sending to the kitchen and charging each say so on their own button.
  const [busy, setBusy] = useState<null | "send" | "charge">(null);
  const [clearing, setClearing] = useState(false);
  const [noteFor, setNoteFor] = useState<Line | null>(null);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  // sent: whether this payment put anything new in front of the kitchen (a tab's food is already there).
  const [done, setDone] = useState<{
    id: string;
    number: number;
    total: number;
    change: number | null;
    earned: number;
    used: number;
    sent: "order" | "new" | null;
  } | null>(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = activeCat === "all" ? categories.flatMap((c) => c.items) : categories.find((c) => c.id === activeCat)?.items ?? [];
    return q ? categories.flatMap((c) => c.items).filter((i) => i.name.toLowerCase().includes(q)) : pool;
  }, [categories, activeCat, query]);

  // The bill: what the tab already has (minus cancelled lines) plus anything still unsent.
  // An online delivery order carries its delivery fee on top (the server adds it the same way).
  const deliveryFee = tab?.deliveryFee ?? 0;
  const totals = useMemo(() => {
    const base = computeTotals({
      lines: [...sentLines.map((i) => ({ unitPrice: i.unitPrice, quantity: i.quantity })), ...lines],
      discount,
      taxRate: settings.taxRate,
      tip,
    });
    return deliveryFee ? { ...base, total: Math.round((base.total + deliveryFee) * 100) / 100 } : base;
  }, [sentLines, lines, discount, settings.taxRate, tip, deliveryFee]);
  const hasItems = lines.length > 0 || sentLines.length > 0;

  // Loyalty: points the guest spends come off what is left to pay; never more than the bill or their balance.
  const guest = tab?.customer ?? customer;
  const guestPoints = loyalty.enabled ? (guest?.points ?? 0) : 0;
  const redeemMax = maxRedeemable(guestPoints, totals.total, loyalty);
  const redeem = Math.min(redeemPoints, redeemMax);
  const redeemValue = pointsValue(redeem, loyalty);
  const due = Math.round((totals.total - redeemValue) * 100) / 100;
  const willEarn = guest ? pointsEarned(totals.subtotal - totals.discount - redeemValue, loyalty) : 0;

  const payments = split
    ? rows.map((r) => ({
        method: r.method,
        amount: Number(r.amount) || 0,
        tendered: r.method === "CASH" && r.tendered ? Number(r.tendered) : undefined,
      }))
    : due > 0
      ? [{ method, amount: due, tendered: method === "CASH" && tendered ? Number(tendered) : undefined }]
      : [];
  const settlement = settlePayments(due, payments);
  const needsShift = requireShift && !shift;
  // A dine-in order goes to a table: the kitchen and the floor staff have to know which.
  const needsTable = !tab && orderType === "DINE_IN" && !tableId && !table.trim();
  const newCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const canCharge =
    hasItems && !busy && !needsShift && !needsTable && settlement.balanced && !settlement.tenderShort && payments.every((p) => p.amount > 0);

  // Stock the open ticket will take, so tiles show what is left after it.
  const reserved = useMemo(() => {
    const total = new Map<string, number>();
    for (const l of lines) addNeeds(total, needsOf(l.menuItemId, l.modifierIds, l.choices), l.quantity);
    return total;
  }, [lines, needsOf]);
  const available = useCallback(
    (inventoryItemId: string) => (stock?.[inventoryItemId]?.quantity ?? 0) - (reserved.get(inventoryItemId) ?? 0),
    [stock, reserved],
  );
  const portionsLeft = (menuItemId: string, modifierIds: string[], choices: ComboChoice[]) =>
    stock ? canMake(needsOf(menuItemId, modifierIds, choices), available) : null;
  const blocked = (menuItemId: string, modifierIds: string[], choices: ComboChoice[]) =>
    !allowNegative && portionsLeft(menuItemId, modifierIds, choices) === 0;

  function add(item: MenuItem) {
    if (item.modifiers.length || comboHasChoices(item.slots)) {
      setPicking(item);
      return;
    }
    addLine(item, [], defaultChoices(item.slots));
  }

  function addLine(item: MenuItem, modifierIds: string[], choices: ComboChoice[]) {
    if (blocked(item.id, modifierIds, choices)) {
      toast.error(t("Not enough stock to make another {name}", { name: item.name }));
      return;
    }
    const key = `${modifierKey(modifierIds)}#${choiceKey(choices)}`;
    const chosen = item.modifiers.filter((m) => modifierIds.includes(m.id));
    const picks = resolvePicks(item.slots, choices).filter((p): p is ComboPick => !!p);
    setLines((prev) => {
      const existing = prev.find(
        (l) => l.menuItemId === item.id && !l.note && `${modifierKey(l.modifierIds)}#${choiceKey(l.choices)}` === key,
      );
      if (existing) return prev.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l));
      return [
        ...prev,
        {
          uid: uid(),
          menuItemId: item.id,
          name: item.name,
          unitPrice: round(priceOf(item).price + chosen.reduce((s, m) => s + m.price, 0) + picksExtra(picks)),
          extras: round(chosen.reduce((s, m) => s + m.price, 0) + picksExtra(picks)),
          special: priceOf(item).special?.name ?? null,
          quantity: 1,
          note: "",
          modifierIds: chosen.map((m) => m.id),
          modifierNames: chosen.map((m) => m.name),
          choices: picks.map((p) => ({ slotId: p.slot.id, menuItemId: p.option.menuItemId })),
          contents: picksLabel(picks.map((p) => ({ name: p.option.name, quantity: p.slot.quantity }))),
        },
      ];
    });
  }

  // A special started or ended: lines not sent yet take the new price (sent lines keep theirs).
  const pricedFor = useRef(runningKey);
  useEffect(() => {
    if (pricedFor.current === runningKey) return;
    pricedFor.current = runningKey;
    setLines((prev) =>
      prev.map((l) => {
        const item = itemById.get(l.menuItemId);
        if (!item) return l;
        const p = priceOf(item);
        return { ...l, unitPrice: Math.round((p.price + l.extras) * 100) / 100, special: p.special?.name ?? null };
      }),
    );
  }, [runningKey, itemById, priceOf]);

  function changeQty(u: string, delta: number) {
    if (delta > 0) {
      const line = lines.find((l) => l.uid === u);
      if (line && blocked(line.menuItemId, line.modifierIds, line.choices)) {
        toast.error(t("Not enough stock to make another {name}", { name: line.name }));
        return;
      }
    }
    setLines((prev) =>
      prev.map((l) => (l.uid === u ? { ...l, quantity: l.quantity + delta } : l)).filter((l) => l.quantity > 0),
    );
  }

  function reset() {
    setLines([]);
    setTable("");
    setTableId("");
    setTabId(null);
    setOrderNote("");
    setCustomer(null);
    setRedeemPoints(0);
    setDiscount(null);
    setTip(0);
    setSplit(false);
    setMethod("CASH");
    setTendered("");
    setRows([]);
  }

  function startSplit() {
    const half = Math.floor((due / 2) * 100) / 100;
    setRows([
      { id: uid(), method: "CARD", amount: half.toFixed(2), tendered: "" },
      { id: uid(), method: "CASH", amount: (due - half).toFixed(2), tendered: "" },
    ]);
    setSplit(true);
  }

  const lineBody = () =>
    lines.map((l) => ({
      menuItemId: l.menuItemId,
      quantity: l.quantity,
      note: l.note || undefined,
      modifierIds: l.modifierIds,
      choices: l.choices,
      unitPrice: l.unitPrice,
    }));
  const newOrderBody = () => ({
    orderType,
    tableId: orderType === "DINE_IN" && tableId ? tableId : undefined,
    tableNumber: orderType === "DINE_IN" && !tableId && table ? table : undefined,
    note: orderNote || undefined,
    items: lineBody(),
    customerId: customer?.id,
  });
  // Only sent for a tab that has no guest yet.
  const tabCustomerId = () => (tab && !tab.customer && customer ? customer.id : undefined);

  /** Sends the unsent lines to the kitchen: opens a tab, or adds a round to the current one. */
  async function send() {
    if (!lines.length || busy || needsTable) return;
    setBusy("send");
    const res = tab
      ? await api<{ id: string; orderNumber: number }>(`/api/orders/${tab.id}/items`, { body: { items: lineBody(), customerId: tabCustomerId() } })
      : await api<{ id: string; orderNumber: number }>("/api/orders", { body: { ...newOrderBody(), open: true } });
    setBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      if (res.status === 409) router.refresh();
      return;
    }
    toast.success(t("Sent to the kitchen · tab #{n}", { n: res.data.orderNumber }));
    setLines([]);
    setTabId(res.data.id);
    router.refresh();
  }

  /** Leaves the current tab (it stays open) to start a fresh order. */
  function leaveTab() {
    if (lines.length) {
      toast.error(t("Send or clear the new items first."));
      return;
    }
    reset();
  }

  function openTab(id: string) {
    if (lines.length && id !== tabId) {
      toast.error(t("Send or clear the new items first."));
      return;
    }
    setTabsOpen(false);
    setTabId(id);
    setCustomer(null);
    setRedeemPoints(0);
    setDiscount(null);
    setTip(0);
    setSplit(false);
    setRows([]);
    setTendered("");
  }

  async function charge() {
    if (!canCharge) return;
    setBusy("charge");
    const sent = tab ? (lines.length ? "new" : null) : "order";
    type Paid = { id: string; orderNumber: number; total: string; changeDue: string | null; pointsEarned?: number; pointsUsed?: number };
    const res = tab
      ? await api<Paid>(`/api/orders/${tab.id}/pay`, { body: { items: lineBody(), discount, tip, payments, customerId: tabCustomerId(), redeemPoints: redeem || undefined } })
      : await api<Paid>("/api/orders", { body: { ...newOrderBody(), discount, tip, payments, redeemPoints: redeem || undefined } });
    setBusy(null);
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
      earned: res.data.pointsEarned ?? 0,
      used: res.data.pointsUsed ?? 0,
      sent,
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
        <ShiftBar shift={shift} required={requireShift} />
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <h1 className="text-[22px] font-semibold tracking-tight">{t("Point of sale")}</h1>
          <Button
            variant={openTabs.length ? "secondary" : "ghost"}
            size="sm"
            icon={ReceiptText}
            onClick={() => setTabsOpen(true)}
            disabled={!openTabs.length}
          >
            {t("Open tabs ({n})", { n: openTabs.length })}
          </Button>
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

        {running.length ? (
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-ember-500/40 bg-ember-50 px-3 py-2 text-[13px] text-ember-700">
            <Clock className="size-4 shrink-0" aria-hidden />
            {running.map((r) => (
              <span key={r.id}>
                <span className="font-semibold">{r.name}</span>{" "}
                {r.start === r.end ? t("on all day") : t("on until {time}", { time: clockLabel(r.end, settings.locale) })}
              </span>
            ))}
          </div>
        ) : null}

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
              const left = portionsLeft(item.id, [], defaultChoices(item.slots));
              const priced = priceOf(item);
              const special = priced.special ? priced : null;
              const soldOut = left === 0;
              return (
                <button
                  key={item.id}
                  onClick={() => add(item)}
                  aria-disabled={soldOut && !allowNegative}
                  className={cn(
                    "group relative flex min-h-[104px] flex-col justify-between rounded-xl border bg-surface p-3.5 text-left shadow-card transition active:scale-[0.98]",
                    inCart ? "border-ember-500 ring-1 ring-ember-500" : "border-line hover:border-line-strong",
                    soldOut && !inCart && "opacity-55",
                  )}
                >
                  <span className="text-[14px] font-medium leading-snug text-ink">{item.name}</span>
                  {item.slots.length ? (
                    <span className="mt-1 line-clamp-2 text-[12px] text-ink-2">
                      {item.slots.map((s) => (s.quantity > 1 ? `${s.quantity}× ${s.name}` : s.name)).join(" + ")}
                    </span>
                  ) : item.description ? (
                    <span className="mt-1 line-clamp-1 text-[12px] text-muted">{item.description}</span>
                  ) : null}
                  <span className="mt-2 flex items-end justify-between gap-2">
                    {special ? (
                      <span className="flex flex-wrap items-baseline gap-x-1.5">
                        <span className="num text-[14px] font-semibold text-ember-600">{fmt.money(special.price)}</span>
                        <s className="num text-[12px] text-faint">{fmt.money(item.price)}</s>
                      </span>
                    ) : (
                      <span className="num text-[14px] font-semibold text-ink-2">{fmt.money(item.price)}</span>
                    )}
                    {left === null ? null : soldOut ? (
                      <span className="rounded-full bg-bad-bg px-2 py-0.5 text-[11.5px] font-medium text-bad">{t("Sold out")}</span>
                    ) : (
                      <span className={cn("num text-[11.5px]", left <= LOW_PORTIONS ? "font-medium text-warn" : "text-faint")}>
                        {t("{n} left", { n: left })}
                      </span>
                    )}
                  </span>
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
            <h2 className="font-semibold tracking-tight">
              {tab ? t("Tab #{n}", { n: tab.orderNumber }) : t("Ticket")}
              {tab?.tableNumber ? <span className="ml-2 font-normal text-muted">{t("Table {n}", { n: tab.tableNumber })}</span> : null}
            </h2>
            <div className="flex items-center gap-3">
              {lines.length ? (
                <button
                  onClick={() => setClearing(true)}
                  className="inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-bad"
                >
                  <Trash2 className="size-3.5" aria-hidden /> {tab ? t("Clear new") : t("Clear")}
                </button>
              ) : null}
              {tab ? (
                <button onClick={leaveTab} className="inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-ink">
                  <X className="size-3.5" aria-hidden /> {t("New order")}
                </button>
              ) : null}
            </div>
          </div>
          {tab ? (
            <p className="mt-1 text-[12.5px] text-muted">
              {t("Opened {time}", { time: fmt.dateTime(tab.createdAt) })} ·{" "}
              <a href={`/receipt/${tab.id}`} target="_blank" rel="noreferrer" className="text-ember-600 hover:underline">
                {t("Print bill")}
              </a>
            </p>
          ) : null}
          <div className={cn("mt-3 grid grid-cols-3 rounded-lg bg-sunken p-0.5", tab && "hidden")}>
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
          {orderType === "DINE_IN" && !tab ? (
            tables.length ? (
              <Select
                value={tableId}
                onChange={(e) => {
                  const picked = tables.find((tb) => tb.id === e.target.value);
                  // A seated table already has a tab: continue that one instead of opening a second.
                  if (picked?.tab) openTab(picked.tab.id);
                  else setTableId(e.target.value);
                }}
                aria-label={t("Table")}
                className="mt-2"
              >
                <option value="">{t("No table")}</option>
                {tables.map((tb) => (
                  <option key={tb.id} value={tb.id}>
                    {tb.tab ? t("{name} · tab #{n}", { name: tb.name, n: tb.tab.orderNumber }) : tb.name}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                value={table}
                onChange={(e) => setTable(e.target.value)}
                placeholder={t("Table number")}
                aria-label={t("Table number")}
                className="mt-2"
                maxLength={20}
              />
            )
          ) : null}
          <CustomerPicker
            customer={guest}
            locked={!!tab?.customer}
            showPoints={loyalty.enabled}
            onChange={(c) => {
              setCustomer(c);
              setRedeemPoints(0);
            }}
          />
        </div>

        <div className="min-h-[120px] flex-1 overflow-y-auto px-4 py-2">
          {tab ? (
            <ul className="divide-y divide-line">
              {tab.items.map((i) => (
                <li key={i.id} className={cn("flex items-start gap-3 py-2", i.voided && "text-faint")}>
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[14px] leading-snug", i.voided && "line-through")}>
                      <span className="num mr-1.5 text-muted">{i.quantity}×</span>
                      {i.name}
                    </p>
                    {i.components.length ? (
                      <p className="text-[12.5px] text-muted">{picksLabel(i.components)}</p>
                    ) : null}
                    {i.modifierNames.length ? <p className="text-[12.5px] text-ink-2">{i.modifierNames.join(" · ")}</p> : null}
                    {i.note ? <p className="text-[12.5px] italic text-ember-700">“{i.note}”</p> : null}
                  </div>
                  <span className="mt-0.5 shrink-0 text-[11.5px]">
                    {i.voided ? (
                      <span className="text-bad">{t("Cancelled")}</span>
                    ) : (
                      <span className={i.kitchenStatus === "READY" ? "font-medium text-good" : "text-muted"}>
                        {t(KITCHEN_LABEL[i.kitchenStatus])}
                      </span>
                    )}
                  </span>
                  <span className={cn("num w-16 shrink-0 text-right text-[13px]", i.voided && "line-through")}>{fmt.money(i.lineTotal)}</span>
                  {!i.voided && can("orders:void") ? (
                    <button
                      onClick={() => setCancelling(i)}
                      className="shrink-0 rounded p-0.5 text-faint hover:text-bad"
                      aria-label={t("Cancel {name}", { name: i.name })}
                    >
                      <X className="size-3.5" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {tab && lines.length ? (
            <p className="mt-3 border-t border-dashed border-line-strong pt-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ember-700">
              {t("New, not sent yet")}
            </p>
          ) : null}
          {lines.length === 0 ? (
            tab ? null : <p className="py-8 text-center text-sm text-muted">{t("Tap items to start an order.")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {lines.map((l) => (
                <li key={l.uid} className="py-2.5">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium leading-snug">{l.name}</p>
                      {l.contents ? <p className="text-[12.5px] text-muted">{l.contents}</p> : null}
                      {l.special ? <p className="text-[12px] font-medium text-ember-600">{t("{name} price", { name: l.special })}</p> : null}
                      {l.modifierNames.length ? (
                        <p className="text-[12.5px] text-ink-2">{l.modifierNames.join(" · ")}</p>
                      ) : null}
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
                      <button
                        onClick={() => changeQty(l.uid, 1)}
                        className={cn(
                          "rounded-md border border-line p-1.5 hover:bg-sunken",
                          blocked(l.menuItemId, l.modifierIds, l.choices) && "opacity-40",
                        )}
                        aria-label={t("Increase")}
                      >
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
            <Button size="sm" variant="secondary" icon={Percent} onClick={() => setDiscountOpen(true)} disabled={!hasItems}>
              {discount ? t("{amount} off", { amount: discount.type === "PERCENT" ? `${discount.value}%` : fmt.money(discount.value) }) : t("Discount")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setTipOpen(true)} disabled={!hasItems}>
              {tip ? t("Tip {amount}", { amount: fmt.money(tip) }) : t("Add tip")}
            </Button>
            {guestPoints > 0 ? (
              <Button size="sm" variant="secondary" icon={Gift} onClick={() => setPointsOpen(true)} disabled={!hasItems || redeemMax === 0}>
                {redeem ? t(redeem === 1 ? "{n} point" : "{n} points", { n: redeem }) : t("Use points")}
              </Button>
            ) : null}
            {tab ? null : (
              <Button
                size="sm"
                variant="secondary"
                icon={MessageSquarePlus}
                onClick={() =>
                  setNoteFor({ uid: "order", menuItemId: "", name: "Order", unitPrice: 0, quantity: 0, note: orderNote, modifierIds: [], modifierNames: [], choices: [], contents: "", extras: 0, special: null })
                }
              >
                {orderNote ? `${t("Order note")} ✓` : t("Order note")}
              </Button>
            )}
          </div>

          <dl className="space-y-1 text-[13.5px]">
            <Row label={t("Subtotal")} value={fmt.money(totals.subtotal)} />
            {totals.discount ? <Row label={t("Discount")} value={`− ${fmt.money(totals.discount)}`} accent /> : null}
            <Row label={t("Tax ({pct}%)", { pct: +(settings.taxRate * 100).toFixed(3) })} value={fmt.money(totals.tax)} muted />
            {totals.tip ? <Row label={t("Tip")} value={fmt.money(totals.tip)} muted /> : null}
            {deliveryFee ? <Row label={t("Delivery")} value={fmt.money(deliveryFee)} muted /> : null}
            <div className="flex items-baseline justify-between border-t border-line pt-2">
              <dt className="font-semibold">{t("Total")}</dt>
              <dd className="num text-[22px] font-semibold tracking-tight">{fmt.money(totals.total)}</dd>
            </div>
            {redeem ? (
              <>
                <Row label={t("Points used ({n})", { n: redeem })} value={`− ${fmt.money(redeemValue)}`} accent />
                <Row label={t("To pay")} value={fmt.money(due)} />
              </>
            ) : null}
            {willEarn ? <p className="text-right text-[12px] text-muted">{t(willEarn === 1 ? "Earns {n} point" : "Earns {n} points", { n: willEarn })}</p> : null}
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
              {method === "CASH" && due > 0 ? (
                <div className="mt-2.5">
                  <div className="flex gap-1.5">
                    {cashSuggestions(due).map((v) => (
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
                        setRows(rows.map((x) => (x.id === r.id ? { ...x, amount: Math.max(due - others, 0).toFixed(2) } : x)));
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
              disabled={!hasItems}
              aria-pressed={split}
              className="px-3"
              title={t("Split payment")}
            >
              {split ? t("Single") : t("Split")}
            </Button>
            <Button variant="accent" size="lg" className="flex-1" disabled={!canCharge} onClick={charge}>
              {busy === "charge" ? t("Charging…") : t("Charge {amount}", { amount: fmt.money(due) })}
            </Button>
          </div>
          {needsShift && hasItems ? (
            <p className="mt-2 text-center text-[12.5px] text-warn">{t("Open a shift to start taking payments.")}</p>
          ) : null}
          {needsTable && hasItems ? (
            <p className="mt-2 text-center text-[12.5px] text-warn">{t("Choose a table for a dine-in order, or make it takeaway.")}</p>
          ) : null}
          {lines.length ? (
            <Button variant="secondary" size="lg" icon={ChefHat} className="mt-2 w-full" disabled={!!busy || needsTable} onClick={send}>
              {busy === "send"
                ? t("Sending…")
                : tab
                ? t((lines.reduce((s, l) => s + l.quantity, 0)) === 1 ? "Send {n} new item to kitchen" : "Send {n} new items to kitchen", { n: lines.reduce((s, l) => s + l.quantity, 0) })
                : t("Send to kitchen, pay later")}
            </Button>
          ) : null}
        </div>
      </aside>

      <Modal open={tabsOpen} onClose={() => setTabsOpen(false)} title={t("Open tabs")} description={t("Sent to the kitchen, not paid yet.")}>
        {openTabs.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{t("No open tabs.")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {openTabs.map((o) => (
              <li key={o.id}>
                <button
                  onClick={() => openTab(o.id)}
                  className={cn("flex w-full items-center gap-3 px-1 py-3 text-left hover:bg-sunken", o.id === tabId && "bg-sunken")}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      #{o.orderNumber}
                      {o.tableNumber ? ` · ${t("Table {n}", { n: o.tableNumber })}` : ` · ${t(enumLabel(o.orderType))}`}
                    </p>
                    <p className="text-[12.5px] text-muted">
                      {t((o.items.filter((i) => !i.voided).reduce((s, i) => s + i.quantity, 0)) === 1 ? "{n} item" : "{n} items", { n: o.items.filter((i) => !i.voided).reduce((s, i) => s + i.quantity, 0) })} ·{" "}
                      {t("opened {time}", { time: fmt.dateTime(o.createdAt) })}
                    </p>
                  </div>
                  <span className="num font-semibold">{fmt.money(o.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {cancelling && tab ? (
        <CancelLineModal
          orderId={tab.id}
          line={cancelling}
          onClose={() => setCancelling(null)}
          onDone={() => {
            setCancelling(null);
            router.refresh();
          }}
        />
      ) : null}

      {picking ? (
        <OptionsModal
          item={picking}
          basePrice={priceOf(picking).price}
          portionsLeft={(ids, choices) => portionsLeft(picking.id, ids, choices)}
          allowNegative={allowNegative}
          onClose={() => setPicking(null)}
          onAdd={(ids, choices) => {
            addLine(picking, ids, choices);
            setPicking(null);
          }}
        />
      ) : null}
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
      <PointsModal
        key={pointsOpen ? "points-open" : "points-closed"}
        open={pointsOpen}
        balance={guestPoints}
        max={redeemMax}
        initial={redeem}
        rules={loyalty}
        onClose={() => setPointsOpen(false)}
        onSave={(n) => {
          setRedeemPoints(n);
          setPointsOpen(false);
          setSplit(false);
          setRows([]);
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

      <ConfirmDialog
        open={clearing}
        onClose={() => setClearing(false)}
        onConfirm={() => {
          if (tab) setLines([]);
          else reset();
          setClearing(false);
        }}
        title={tab ? t("Clear the new items?") : t("Clear this ticket?")}
        description={t(
          newCount === 1
            ? "{n} item will be removed. Nothing has been sent to the kitchen yet."
            : "{n} items will be removed. Nothing has been sent to the kitchen yet.",
          { n: newCount },
        )}
        confirmLabel={t("Clear")}
        danger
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
            {done.earned || done.used ? (
              <p className="mt-3 text-[13px] text-ember-600">
                {[
                  done.used ? t(done.used === 1 ? "{n} point used" : "{n} points used", { n: done.used }) : null,
                  done.earned ? t(done.earned === 1 ? "{n} point earned" : "{n} points earned", { n: done.earned }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            {done.sent ? (
              <p className="mt-4 text-[13px] text-muted">
                {done.sent === "new" ? t("The new items have been sent to the kitchen.") : t("The ticket has been sent to the kitchen.")}
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

const KITCHEN_LABEL: Record<OpenTab["items"][number]["kitchenStatus"], string> = {
  NEW: "Waiting",
  PREPARING: "Cooking",
  READY: "Ready",
  SERVED: "Served",
};

function CancelLineModal({
  orderId,
  line,
  onClose,
  onDone,
}: {
  orderId: string;
  line: OpenTab["items"][number];
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const { fmt } = useApp();
  const t = useT();
  const [reason, setReason] = useState("");
  // Food not started yet goes back on the shelf; once cooked it is usually waste.
  const [restock, setRestock] = useState(line.kitchenStatus === "NEW");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api(`/api/orders/${orderId}/items/${line.id}/void`, { body: { reason, restock } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Cancelled {n} × {name}", { n: line.quantity, name: line.name }));
    onDone();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t("Cancel {n} × {name}?", { n: line.quantity, name: line.name })}
      description={t("Takes {amount} off the bill. The kitchen sees it as cancelled.", { amount: fmt.money(line.lineTotal) })}
      size="sm"
    >
      <form onSubmit={save}>
        <Field label={t("Reason")}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("e.g. Wrong item, guest changed mind")} maxLength={300} required autoFocus />
        </Field>
        <label className="mt-3 flex items-start gap-2 text-[13px]">
          <input type="checkbox" className="mt-0.5" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
          <span>
            {t("Return ingredients to stock")}
            <span className="block text-[12px] text-muted">{t("Untick if the food was already made and will be thrown away.")}</span>
          </span>
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Keep it")}
          </Button>
          <Button type="submit" variant="danger" disabled={busy || reason.trim().length < 3}>
            {busy ? t("Saving…") : t("Cancel item")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function OptionsModal({
  item,
  basePrice,
  portionsLeft,
  allowNegative,
  onClose,
  onAdd,
}: {
  item: MenuItem;
  basePrice: number;
  portionsLeft: (modifierIds: string[], choices: ComboChoice[]) => number | null;
  allowNegative: boolean;
  onClose: () => void;
  onAdd: (modifierIds: string[], choices: ComboChoice[]) => void;
}) {
  const { fmt } = useApp();
  const t = useT();
  const [selected, setSelected] = useState<string[]>([]);
  // Set meals start with the default dish in every part.
  const [choices, setChoices] = useState<ComboChoice[]>(() => defaultChoices(item.slots));
  const picks = resolvePicks(item.slots, choices).filter((p): p is ComboPick => !!p);
  const price =
    basePrice + item.modifiers.filter((m) => selected.includes(m.id)).reduce((s, m) => s + m.price, 0) + picksExtra(picks);
  const left = portionsLeft(selected, choices);
  const cannot = !allowNegative && left === 0;
  const pick = (slotId: string, menuItemId: string) =>
    setChoices((prev) => [...prev.filter((c) => c.slotId !== slotId), { slotId, menuItemId }]);

  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      description={item.slots.length ? t("Pick the dishes for this set meal.") : t("Pick any options for this dish.")}
      size="sm"
    >
      {item.slots.length ? (
        <div className="mb-4 space-y-3">
          {item.slots.map((slot) => {
            const current = choices.find((c) => c.slotId === slot.id)?.menuItemId;
            return (
              <fieldset key={slot.id}>
                <legend className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">
                  {slot.quantity > 1 ? `${slot.quantity}× ${slot.name}` : slot.name}
                </legend>
                {slot.options.length === 1 ? (
                  <p className="rounded-lg bg-sunken px-3 py-2 text-[14px]">{slot.options[0].name}</p>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {slot.options.map((o) => {
                      const on = current === o.menuItemId;
                      const swapped = [...choices.filter((c) => c.slotId !== slot.id), { slotId: slot.id, menuItemId: o.menuItemId }];
                      // A dish taken off the menu, or one we have no stock for, cannot be picked.
                      const out = !o.available || (!on && !allowNegative && portionsLeft(selected, swapped) === 0);
                      return (
                        <button
                          key={o.menuItemId}
                          type="button"
                          aria-pressed={on}
                          disabled={out}
                          onClick={() => pick(slot.id, o.menuItemId)}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-left text-[13.5px] transition",
                            on ? "border-ink bg-sunken font-medium" : "border-line hover:border-line-strong",
                            out && "cursor-not-allowed opacity-50",
                          )}
                        >
                          <span className="block leading-snug">{o.name}</span>
                          {out ? (
                            <span className="text-[11.5px] text-bad">{t("Out of stock")}</span>
                          ) : o.extraPrice ? (
                            <span className="num text-[11.5px] text-muted">+{fmt.money(o.extraPrice)}</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </fieldset>
            );
          })}
        </div>
      ) : null}
      {item.slots.length && item.modifiers.length ? (
        <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">{t("Options")}</p>
      ) : null}
      <ul className="space-y-1.5">
        {item.modifiers.map((m) => {
          const on = selected.includes(m.id);
          const next = on ? selected.filter((x) => x !== m.id) : [...selected, m.id];
          // An add-on that needs stock we do not have cannot be picked (leave-offs only free stock up).
          const unavailable = !on && m.kind === "ADD" && !allowNegative && portionsLeft(next, choices) === 0;
          return (
            <li key={m.id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={unavailable}
                onClick={() => setSelected(next)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-[14px] transition",
                  on ? "border-ink bg-sunken" : "border-line hover:border-line-strong",
                  unavailable && "cursor-not-allowed opacity-50",
                )}
              >
                <span
                  className={cn(
                    "grid size-4.5 shrink-0 place-items-center rounded border text-[11px]",
                    on ? "border-ink bg-ink text-on-ink" : "border-line-strong",
                  )}
                  aria-hidden
                >
                  {on ? "✓" : ""}
                </span>
                <span className="flex-1">
                  {m.name}
                  {unavailable ? <span className="ml-2 text-[12px] text-bad">{t("Out of stock")}</span> : null}
                </span>
                {m.price ? <span className="num text-[13px] text-muted">+{fmt.money(m.price)}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {left !== null ? (
        <p className={cn("mt-3 text-[12.5px]", cannot ? "text-bad" : left <= LOW_PORTIONS ? "text-warn" : "text-muted")}>
          {cannot ? t("Not enough stock to make this.") : t("Stock for {n} more like this", { n: left })}
        </p>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button variant="accent" data-autofocus disabled={cannot || picks.length !== item.slots.length} onClick={() => onAdd(selected, choices)}>
          {t("Add {amount}", { amount: fmt.money(price) })}
        </Button>
      </div>
    </Modal>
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

function PointsModal({
  open,
  balance,
  max,
  initial,
  rules,
  onClose,
  onSave,
}: {
  open: boolean;
  balance: number;
  max: number;
  initial: number;
  rules: LoyaltyRules;
  onClose: () => void;
  onSave: (points: number) => void;
}) {
  const { fmt } = useApp();
  const t = useT();
  const [text, setText] = useState(initial ? String(initial) : "");
  const n = Math.floor(Number(text) || 0);
  const tooFew = n > 0 && n < rules.minRedeem;
  const valid = n >= 0 && n <= max && !tooFew;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("Use points")}
      description={t(balance === 1 ? "{n} point available, worth {amount}." : "{n} points available, worth {amount}.", { n: balance, amount: fmt.money(pointsValue(balance, rules)) })}
      size="sm"
    >
      <Field
        label={t("Points to use")}
        hint={
          tooFew
            ? t(rules.minRedeem === 1 ? "Use at least {n} point at a time." : "Use at least {n} points at a time.", { n: rules.minRedeem })
            : n > max
              ? t(max === 1 ? "At most {n} point on this bill." : "At most {n} points on this bill.", { n: max })
              : n > 0
                ? t("{amount} off the bill.", { amount: fmt.money(pointsValue(n, rules)) })
                : undefined
        }
      >
        <div className="flex gap-2">
          <Input type="number" min="0" step="1" max={max} value={text} onChange={(e) => setText(e.target.value)} className="num" />
          <Button variant="secondary" onClick={() => setText(String(max))}>
            {t("Max {n}", { n: max })}
          </Button>
        </div>
      </Field>
      <div className="mt-4 flex justify-end gap-2">
        {initial ? (
          <Button variant="ghost" onClick={() => onSave(0)}>
            {t("Don't use points")}
          </Button>
        ) : null}
        <Button onClick={() => onSave(n)} disabled={!valid}>
          {t("Apply")}
        </Button>
      </div>
    </Modal>
  );
}

/** "19:00" as the restaurant writes times, e.g. "7:00 PM". */
function clockLabel(hhmm: string, locale: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2000, 0, 1, h, m)));
}
