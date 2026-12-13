"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Button, ButtonLink, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/client-api";
import { useT } from "@/components/i18n-provider";

type Stock = { id: string; name: string; unit: string; unitCost: number; quantity: number; supplierId: string | null; shelfLifeDays: number | null };
// expiresOn empty: the server fills it in from the item's shelf life (if any).
type Line = { key: number; inventoryItemId: string; quantity: string; unitCost: string; expiresOn: string };

type FromOrder = {
  id: string;
  number: number;
  supplierId: string | null;
  lines: { inventoryItemId: string; quantity: number; unitCost: number }[];
};

let k = 0;

export function ReceiveForm({
  inventory,
  suppliers,
  order,
  hasShift,
}: {
  inventory: Stock[];
  suppliers: { id: string; name: string }[];
  order: FromOrder | null;
  /** The signed-in user has a cash drawer shift open, so cash can be paid from the till. */
  hasShift: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { fmt, settings } = useApp();
  const t = useT();
  const [supplierId, setSupplierId] = useState(order?.supplierId ?? "");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [updateCost, setUpdateCost] = useState(true);
  const [lines, setLines] = useState<Line[]>(() =>
    (order?.lines ?? [])
      .filter((l) => inventory.some((i) => i.id === l.inventoryItemId))
      .map((l) => ({ key: ++k, inventoryItemId: l.inventoryItemId, quantity: String(l.quantity), unitCost: String(l.unitCost), expiresOn: "" })),
  );
  const [busy, setBusy] = useState(false);
  // How the bill was settled on arrival; anything unpaid goes on the supplier's account.
  const [payMode, setPayMode] = useState<"full" | "part" | "credit">("full");
  const [paidText, setPaidText] = useState("");
  const [fromTill, setFromTill] = useState(false);

  const byId = new Map(inventory.map((i) => [i.id, i]));
  // Today on the restaurant's clock, for the default expiry dates shown.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: settings.timezone }).format(new Date());
  const defaultExpiry = (days: number | null | undefined) => {
    if (days == null) return null;
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const used = new Set(lines.map((l) => l.inventoryItemId));
  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0), 0);
  const roundedTotal = Math.round(total * 100) / 100;
  const paid = payMode === "full" ? roundedTotal : payMode === "credit" ? 0 : Math.min(Number(paidText) || 0, roundedTotal);
  const due = Math.round((roundedTotal - paid) * 100) / 100;
  const supplierName = suppliers.find((s) => s.id === supplierId)?.name;
  const payInvalid = (due > 0 && !supplierId) || (payMode === "part" && !(Number(paidText) >= 0 && Number(paidText) <= roundedTotal));
  const invalid = payInvalid || !lines.length || lines.some((l) => !l.inventoryItemId || !(Number(l.quantity) > 0) || l.unitCost === "" || Number(l.unitCost) < 0);

  function addLine(id?: string) {
    const item = id ? byId.get(id) : inventory.find((i) => !used.has(i.id));
    if (!item) return;
    setLines((prev) => [...prev, { key: ++k, inventoryItemId: item.id, quantity: "", unitCost: String(item.unitCost), expiresOn: "" }]);
  }

  function addSupplierItems(sid: string) {
    const items = inventory.filter((i) => i.supplierId === sid && !used.has(i.id));
    setLines((prev) => [...prev, ...items.map((i) => ({ key: ++k, inventoryItemId: i.id, quantity: "", unitCost: String(i.unitCost), expiresOn: "" }))]);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api("/api/purchases", {
      body: {
        supplierId: supplierId || null,
        reference: reference || undefined,
        note: note || undefined,
        updateCost,
        lines: lines.map((l) => ({
          inventoryItemId: l.inventoryItemId,
          quantity: Number(l.quantity),
          unitCost: Number(l.unitCost),
          expiresOn: l.expiresOn || undefined,
        })),
        purchaseOrderId: order?.id,
        payment: { paid, fromTill: fromTill && hasShift && paid > 0 },
      },
    });
    if (!res.ok) {
      setBusy(false);
      return toast.error(res.error);
    }
    // Stay busy until the next page shows: pressing again in between would save it twice.
    toast.success(t("Delivery received · {amount}", { amount: fmt.money(total) }));
    router.push(order ? `/purchases/orders/${order.id}` : "/purchases");
    router.refresh();
  }

  if (!inventory.length) {
    return <EmptyState title={t("No stock items")} description={t("Create stock items on the Inventory page first.")} action={<ButtonLink href="/inventory">{t("Go to inventory")}</ButtonLink>} />;
  }

  const supplierHasItems = supplierId && inventory.some((i) => i.supplierId === supplierId && !used.has(i.id));

  return (
    <form onSubmit={submit} className="max-w-4xl">
      <ButtonLink href="/purchases" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Deliveries")}
      </ButtonLink>
      <PageHeader
        title={order ? t("Receive purchase order #{n}", { n: order.number }) : t("Receive delivery")}
        description={
          order
            ? t("Filled in from the order. Change quantities and prices to match what actually arrived and the invoice.")
            : t("Adds stock and records what you paid per unit.")
        }
      />

      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("Supplier")}>
            <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">{t("No supplier")}</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Invoice / reference")}>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} placeholder="INV-1042" />
          </Field>
          <Field label={t("Note")}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          </Field>
        </div>
      </Card>

      <Card className="mt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">{t("Lines")}</h2>
          <div className="flex gap-2">
            {supplierHasItems ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => addSupplierItems(supplierId)}>
                {t("Add this supplier's items")}
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="secondary" icon={Plus} onClick={() => addLine()} disabled={used.size === inventory.length}>
              {t("Line")}
            </Button>
          </div>
        </div>

        {lines.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong py-8 text-center text-sm text-muted">{t("Add the items in this delivery.")}</p>
        ) : (
          <div className="space-y-2">
            <div className="hidden grid-cols-[1fr_120px_120px_150px_100px_32px] gap-2 px-1 text-[12px] font-medium text-muted sm:grid">
              <span>{t("Item")}</span>
              <span>{t("Quantity")}</span>
              <span>{t("Unit cost")}</span>
              <span>{t("Expires")}</span>
              <span className="text-right">{t("Line total")}</span>
              <span />
            </div>
            {lines.map((l) => {
              const item = byId.get(l.inventoryItemId);
              const changed = item && l.unitCost !== "" && Math.abs(Number(l.unitCost) - item.unitCost) > 0.0001;
              return (
                <div key={l.key} className="grid grid-cols-2 items-start gap-2 rounded-lg border border-line p-2 sm:grid-cols-[1fr_120px_120px_150px_100px_32px] sm:border-0 sm:p-0">
                  <Select
                    className="col-span-2 sm:col-span-1"
                    value={l.inventoryItemId}
                    aria-label={t("Item")}
                    onChange={(e) => {
                      const next = byId.get(e.target.value);
                      setLines(lines.map((x) => (x.key === l.key ? { ...x, inventoryItemId: e.target.value, unitCost: next ? String(next.unitCost) : x.unitCost } : x)));
                    }}
                  >
                    {inventory
                      .filter((i) => i.id === l.inventoryItemId || !used.has(i.id))
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({t("{qty} on hand", { qty: `${fmt.number(i.quantity, 2)} ${i.unit}` })})
                        </option>
                      ))}
                  </Select>
                  <div className="relative">
                    <Input type="number" step="any" min="0" placeholder={t("Qty")} aria-label={t("Quantity")} value={l.quantity} onChange={(e) => setLines(lines.map((x) => (x.key === l.key ? { ...x, quantity: e.target.value } : x)))} className="pr-10" />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-faint">{item?.unit}</span>
                  </div>
                  <div>
                    <Input type="number" step="any" min="0" aria-label={t("Unit cost")} value={l.unitCost} onChange={(e) => setLines(lines.map((x) => (x.key === l.key ? { ...x, unitCost: e.target.value } : x)))} />
                    {changed ? <p className="mt-0.5 text-[11.5px] text-warn">{t("was {amount}", { amount: fmt.money(item.unitCost) })}</p> : null}
                  </div>
                  <div>
                    <Input
                      type="date"
                      aria-label={t("Expiry date")}
                      value={l.expiresOn}
                      min={today}
                      onChange={(e) => setLines(lines.map((x) => (x.key === l.key ? { ...x, expiresOn: e.target.value } : x)))}
                    />
                    {!l.expiresOn && defaultExpiry(item?.shelfLifeDays) ? (
                      <p className="mt-0.5 text-[11.5px] text-muted">{t("Default {date}", { date: fmt.calendarDate(defaultExpiry(item?.shelfLifeDays)!) })}</p>
                    ) : null}
                  </div>
                  <p className="num self-center text-right text-sm">{fmt.money((Number(l.quantity) || 0) * (Number(l.unitCost) || 0))}</p>
                  <button type="button" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="grid h-9 place-items-center text-faint hover:text-bad" aria-label={t("Remove line")}>
                    <X className="size-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 border-t border-line pt-4">
          <p className="mb-2 text-[13px] font-medium text-ink-2">{t("Payment")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg border border-line bg-sunken p-0.5">
              {(
                [
                  { id: "full", label: "Paid in full" },
                  { id: "part", label: "Part paid" },
                  { id: "credit", label: "On credit" },
                ] as const
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setPayMode(o.id)}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-medium transition ${payMode === o.id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
                >
                  {t(o.label)}
                </button>
              ))}
            </div>
            {payMode === "part" ? (
              <div className="w-40">
                <Input
                  type="number"
                  step="any"
                  min="0"
                  max={roundedTotal}
                  placeholder={t("Paid now")}
                  aria-label={t("Paid now")}
                  value={paidText}
                  onChange={(e) => setPaidText(e.target.value)}
                />
              </div>
            ) : null}
            {hasShift && paid > 0 ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={fromTill} onChange={(e) => setFromTill(e.target.checked)} className="size-4 accent-ink" />
                {t("Paid in cash from the till")}
              </label>
            ) : null}
          </div>
          {due > 0 ? (
            <p className={`mt-2 text-[13px] ${supplierId ? "text-muted" : "text-bad"}`}>
              {supplierId
                ? t("{amount} goes on {name}'s account, to pay later.", { amount: fmt.money(due), name: supplierName ?? "" })
                : t("Pick the supplier to buy on credit.")}
            </p>
          ) : null}
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={updateCost} onChange={(e) => setUpdateCost(e.target.checked)} className="size-4 accent-ink" />
            {t("Update unit costs (weighted average)")}
          </label>
          <div className="flex items-center gap-4">
            <p className="text-sm text-muted">
              {t("Total")} <span className="num ml-1 text-lg font-semibold text-ink">{fmt.money(total)}</span>
            </p>
            <Button type="submit" disabled={busy || invalid}>
              {busy ? t("Receiving…") : t("Receive stock")}
            </Button>
          </div>
        </div>
      </Card>
      <p className="mt-3 text-[12.5px] text-muted">
        {t("Deliveries are stock (an asset), not an expense. Their cost reaches your P&L as COGS when the ingredients are sold, or as waste.")}
      </p>
    </form>
  );
}
