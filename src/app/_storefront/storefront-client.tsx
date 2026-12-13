"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bike, ChefHat, MapPin, Minus, Phone, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { Modal } from "@/components/modal";
import { Button, Field, Input, TextArea } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn, makeFormatter } from "@/lib/format";
import { computeTotals } from "@/lib/pricing";
import type { StorefrontItem } from "@/lib/storefront";

type Category = { id: string; name: string; items: StorefrontItem[] };
type Line = { key: string; item: StorefrontItem; modifierIds: string[]; quantity: number };

const GUEST_KEY = "ck-guest";

export function StorefrontClient({
  restaurant,
  locale,
  taxRate,
  options,
  branches,
  branchId,
  menu,
}: {
  restaurant: { name: string; phone: string | null; notice: string | null };
  locale: { currency: string; locale: string; timezone: string };
  taxRate: number;
  options: { pickup: boolean; delivery: boolean; deliveryFee: number; minOrder: number };
  branches: { id: string; name: string; address: string | null }[];
  branchId: string;
  menu: Category[];
}) {
  const t = useT();
  const router = useRouter();
  const fmt = useMemo(() => makeFormatter(locale), [locale]);
  const [lines, setLines] = useState<Line[]>([]);
  const [picking, setPicking] = useState<StorefrontItem | null>(null);
  const [checkout, setCheckout] = useState(false);
  const [orderType, setOrderType] = useState<"TAKEAWAY" | "DELIVERY">(options.delivery ? "DELIVERY" : "TAKEAWAY");
  const [guest, setGuest] = useState({ name: "", phone: "", address: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Returning guests do not retype their details.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "null");
      if (saved) setGuest((g) => ({ ...g, name: saved.name ?? "", phone: saved.phone ?? "", address: saved.address ?? "" }));
    } catch {
      // ignore a corrupt entry
    }
  }, []);

  const unitPrice = (l: { item: StorefrontItem; modifierIds: string[] }) =>
    l.item.price + l.item.modifiers.filter((m) => l.modifierIds.includes(m.id)).reduce((s, m) => s + m.price, 0);
  const totals = computeTotals({ lines: lines.map((l) => ({ unitPrice: unitPrice(l), quantity: l.quantity })), discount: null, taxRate, tip: 0 });
  const fee = orderType === "DELIVERY" ? options.deliveryFee : 0;
  const total = totals.total + fee;
  const count = lines.reduce((s, l) => s + l.quantity, 0);
  const belowMin = totals.subtotal < options.minOrder;

  function add(item: StorefrontItem, modifierIds: string[] = []) {
    const key = `${item.id}:${[...modifierIds].sort().join(",")}`;
    setLines((ls) => (ls.some((l) => l.key === key) ? ls.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l)) : [...ls, { key, item, modifierIds, quantity: 1 }]));
  }
  const bump = (key: string, d: number) =>
    setLines((ls) => ls.flatMap((l) => (l.key !== key ? [l] : l.quantity + d <= 0 ? [] : [{ ...l, quantity: l.quantity + d }])));

  async function place(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api<{ token: string }>("/api/storefront/orders", {
      body: {
        branchId,
        orderType,
        name: guest.name,
        phone: guest.phone,
        address: orderType === "DELIVERY" ? guest.address : undefined,
        note: guest.note || undefined,
        items: lines.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity, modifierIds: l.modifierIds, unitPrice: unitPrice(l) })),
      },
    });
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    localStorage.setItem(GUEST_KEY, JSON.stringify({ name: guest.name, phone: guest.phone, address: guest.address }));
    router.push(`/track/${res.data.token}`);
  }

  const basket = (
    <div className="space-y-3">
      {lines.length === 0 ? (
        <p className="py-6 text-center text-[13.5px] text-muted">{t("Your basket is empty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center gap-2 py-2 text-[13.5px]">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{l.item.name}</p>
                {l.modifierIds.length ? (
                  <p className="truncate text-[12px] text-muted">
                    {l.item.modifiers.filter((m) => l.modifierIds.includes(m.id)).map((m) => (m.kind === "REMOVE" ? t("No {name}", { name: m.name }) : m.name)).join(", ")}
                  </p>
                ) : null}
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => bump(l.key, -1)} className="grid size-7 place-items-center rounded-full border border-line" aria-label={t("One less")}>
                  {l.quantity === 1 ? <Trash2 className="size-3.5" /> : <Minus className="size-3.5" />}
                </button>
                <span className="num w-6 text-center">{l.quantity}</span>
                <button type="button" onClick={() => bump(l.key, 1)} className="grid size-7 place-items-center rounded-full border border-line" aria-label={t("One more")}>
                  <Plus className="size-3.5" />
                </button>
              </div>
              <span className="num w-20 text-right">{fmt.money(unitPrice(l) * l.quantity)}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="space-y-1 border-t border-line pt-2 text-[13.5px]">
        <div className="flex justify-between">
          <dt>{t("Subtotal")}</dt>
          <dd className="num">{fmt.money(totals.subtotal)}</dd>
        </div>
        {totals.tax ? (
          <div className="flex justify-between text-muted">
            <dt>{t("Tax")}</dt>
            <dd className="num">{fmt.money(totals.tax)}</dd>
          </div>
        ) : null}
        {fee ? (
          <div className="flex justify-between text-muted">
            <dt>{t("Delivery")}</dt>
            <dd className="num">{fmt.money(fee)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between text-[15px] font-semibold">
          <dt>{t("Total")}</dt>
          <dd className="num">{fmt.money(total)}</dd>
        </div>
      </dl>
      {lines.length && belowMin ? <p className="text-[12.5px] text-warn">{t("The minimum order is {amount}", { amount: fmt.money(options.minOrder) })}</p> : null}
      <Button className="w-full" disabled={!lines.length || belowMin} onClick={() => setCheckout(true)}>
        {t("Checkout")}
      </Button>
    </div>
  );

  return (
    <div className="min-h-screen bg-paper pb-24 lg:pb-0">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-4">
          <div className="grid size-10 place-items-center rounded-xl bg-ember-500 text-white">
            <ChefHat className="size-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-semibold tracking-tight">{restaurant.name}</h1>
            <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
              {restaurant.phone ? (
                <a href={`tel:${restaurant.phone}`} className="inline-flex items-center gap-1 hover:text-ink">
                  <Phone className="size-3.5" aria-hidden /> {restaurant.phone}
                </a>
              ) : null}
              {branches.find((b) => b.id === branchId)?.address ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" aria-hidden /> {branches.find((b) => b.id === branchId)!.address}
                </span>
              ) : null}
            </p>
          </div>
          {branches.length > 1 ? (
            <select
              value={branchId}
              onChange={(e) => {
                setLines([]);
                router.push(`/?branch=${e.target.value}`);
              }}
              className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-[14px]"
              aria-label={t("Branch")}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
        {restaurant.notice ? <p className="bg-ember-50 px-4 py-2 text-center text-[13px] text-ember-700">{restaurant.notice}</p> : null}
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
          {menu.map((c) => (
            <a key={c.id} href={`#c-${c.id}`} className="whitespace-nowrap rounded-full border border-line px-3 py-1 text-[13px] hover:bg-sunken">
              {c.name}
            </a>
          ))}
        </nav>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_340px]">
        <main className="space-y-8">
          {menu.length === 0 ? <p className="text-muted">{t("Nothing on the menu right now. Please call us.")}</p> : null}
          {menu.map((c) => (
            <section key={c.id} id={`c-${c.id}`} className="scroll-mt-4">
              <h2 className="mb-3 text-lg font-semibold tracking-tight">{c.name}</h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {c.items.map((i) => (
                  <li key={i.id} className="flex gap-3 rounded-card border border-line bg-surface p-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{i.name}</p>
                      {i.description ? <p className="line-clamp-2 text-[13px] text-muted">{i.description}</p> : null}
                      <p className="mt-1 text-[14px]">
                        <span className="num font-semibold">{fmt.money(i.price)}</span>
                        {i.regularPrice != null ? <span className="num ml-2 text-[12.5px] text-faint line-through">{fmt.money(i.regularPrice)}</span> : null}
                        {i.specialName ? <span className="ml-2 rounded bg-ember-50 px-1.5 py-0.5 text-[11.5px] text-ember-700">{i.specialName}</span> : null}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" icon={Plus} onClick={() => (i.modifiers.length ? setPicking(i) : add(i))} aria-label={t("Add {name}", { name: i.name })} className="self-center" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </main>
        <aside className="hidden lg:block">
          <div className="sticky top-4 rounded-card border border-line bg-surface p-4">
            <h2 className="mb-2 flex items-center gap-2 font-semibold">
              <ShoppingBag className="size-4" aria-hidden /> {t("Your order")}
            </h2>
            {basket}
          </div>
        </aside>
      </div>

      {count ? (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface p-3 lg:hidden">
          <Button className="w-full" onClick={() => setCheckout(true)}>
            {t("View basket ({n}) · {total}", { n: count, total: fmt.money(total) })}
          </Button>
        </div>
      ) : null}

      {picking ? <OptionsModal item={picking} fmt={fmt} onClose={() => setPicking(null)} onAdd={(ids) => { add(picking, ids); setPicking(null); }} /> : null}

      {checkout ? (
        <Modal open onClose={() => setCheckout(false)} title={t("Your order")}>
          <div className="space-y-4">
            <div className="lg:hidden">{basket}</div>
            {lines.length ? (
              <form onSubmit={place} className="space-y-3">
                {options.pickup && options.delivery ? (
                  <div className="grid grid-cols-2 rounded-lg bg-sunken p-0.5">
                    {(
                      [
                        ["DELIVERY", t("Delivery"), Bike],
                        ["TAKEAWAY", t("Pickup"), ShoppingBag],
                      ] as const
                    ).map(([id, label, Icon]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setOrderType(id)}
                        className={cn("flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[13.5px] font-medium", orderType === id ? "bg-surface shadow-card" : "text-ink-2")}
                      >
                        <Icon className="size-4" aria-hidden /> {label}
                      </button>
                    ))}
                  </div>
                ) : null}
                <Field label={t("Your name")}>
                  <Input value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} required maxLength={80} autoComplete="name" />
                </Field>
                <Field label={t("Mobile number")}>
                  <Input type="tel" inputMode="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} required autoComplete="tel" placeholder="01XXXXXXXXX" />
                </Field>
                {orderType === "DELIVERY" ? (
                  <Field label={t("Delivery address")}>
                    <TextArea rows={2} value={guest.address} onChange={(e) => setGuest({ ...guest, address: e.target.value })} required minLength={5} maxLength={300} autoComplete="street-address" />
                  </Field>
                ) : null}
                <Field label={t("Note for the kitchen")}>
                  <Input value={guest.note} onChange={(e) => setGuest({ ...guest, note: e.target.value })} maxLength={500} placeholder={t("Optional")} />
                </Field>
                <p className="text-[12.5px] text-muted">
                  {orderType === "DELIVERY" ? t("Pay {total} in cash when the food arrives.", { total: fmt.money(total) }) : t("Pay {total} when you pick it up.", { total: fmt.money(total) })}
                </p>
                {error ? <p className="rounded-lg bg-bad-bg px-3 py-2 text-[13px] text-bad">{t(error)}</p> : null}
                <Button type="submit" className="w-full" disabled={busy || belowMin}>
                  {busy ? t("Placing order…") : t("Place order · {total}", { total: fmt.money(total) })}
                </Button>
              </form>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function OptionsModal({
  item,
  fmt,
  onClose,
  onAdd,
}: {
  item: StorefrontItem;
  fmt: ReturnType<typeof makeFormatter>;
  onClose: () => void;
  onAdd: (modifierIds: string[]) => void;
}) {
  const t = useT();
  const [ids, setIds] = useState<string[]>([]);
  const price = item.price + item.modifiers.filter((m) => ids.includes(m.id)).reduce((s, m) => s + m.price, 0);
  return (
    <Modal open onClose={onClose} title={item.name} size="sm">
      <div className="space-y-3">
        <ul className="space-y-1">
          {item.modifiers.map((m) => (
            <li key={m.id}>
              <label className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[14px] hover:bg-sunken">
                <input type="checkbox" checked={ids.includes(m.id)} onChange={(e) => setIds((x) => (e.target.checked ? [...x, m.id] : x.filter((y) => y !== m.id)))} />
                <span className="flex-1">{m.kind === "REMOVE" ? t("No {name}", { name: m.name }) : m.name}</span>
                {m.price ? <span className="num text-muted">+{fmt.money(m.price)}</span> : null}
              </label>
            </li>
          ))}
        </ul>
        <Button className="w-full" onClick={() => onAdd(ids)}>
          {t("Add · {price}", { price: fmt.money(price) })}
        </Button>
      </div>
    </Modal>
  );
}
