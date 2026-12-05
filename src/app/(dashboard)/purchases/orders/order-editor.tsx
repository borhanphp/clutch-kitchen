"use client";

import { Plus, Trash2, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useT } from "@/components/i18n-provider";
import { Button, Field, Input, Select } from "@/components/ui";
import { cn } from "@/lib/format";

export type PoStock = { id: string; name: string; unit: string; unitCost: number; quantity: number; supplierId: string | null };
export type PoSupplier = { id: string; name: string };
/** Why a line was suggested: shown under the item so the buyer can judge the quantity. */
export type LineHint = { reorderLevel: number; target: number; onOrder: number };
export type DraftLine = { key: number; inventoryItemId: string; quantity: string; unitCost: string; include: boolean; hint?: LineHint };
export type DraftOrder = { key: number; supplierId: string; note: string; expectedAt: string; lines: DraftLine[] };

let seq = 0;
export const nextKey = () => ++seq;

export const lineTotal = (l: DraftLine) => (l.include ? (Number(l.quantity) || 0) * (Number(l.unitCost) || 0) : 0);
export const orderTotal = (o: DraftOrder) => o.lines.reduce((s, l) => s + lineTotal(l), 0);
export const includedLines = (o: DraftOrder) => o.lines.filter((l) => l.include);
export const orderInvalid = (o: DraftOrder) =>
  includedLines(o).length === 0 ||
  includedLines(o).some((l) => !(Number(l.quantity) > 0) || l.unitCost === "" || !(Number(l.unitCost) >= 0));

export function orderBody(o: DraftOrder) {
  return {
    supplierId: o.supplierId || null,
    note: o.note,
    expectedAt: o.expectedAt,
    lines: includedLines(o).map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: Number(l.quantity), unitCost: Number(l.unitCost) })),
  };
}

export function OrderEditor({
  order,
  onChange,
  onRemove,
  stock,
  suppliers,
  takenElsewhere,
}: {
  order: DraftOrder;
  onChange: (o: DraftOrder) => void;
  onRemove?: () => void;
  stock: PoStock[];
  suppliers: PoSupplier[];
  /** Items already ticked on another order on the same screen. */
  takenElsewhere?: Set<string>;
}) {
  const t = useT();
  const { fmt } = useApp();
  const byId = new Map(stock.map((s) => [s.id, s]));
  const used = new Set(order.lines.map((l) => l.inventoryItemId));
  const free = stock.filter((s) => !used.has(s.id));
  const setLine = (key: number, patch: Partial<DraftLine>) =>
    onChange({ ...order, lines: order.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) });

  function addLine(id: string) {
    const item = byId.get(id);
    if (!item) return;
    onChange({
      ...order,
      lines: [...order.lines, { key: nextKey(), inventoryItemId: id, quantity: "", unitCost: String(item.unitCost), include: true }],
    });
  }

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-[1fr_170px_1fr_auto] sm:items-end">
        <Field label={t("Supplier")}>
          <Select value={order.supplierId} onChange={(e) => onChange({ ...order, supplierId: e.target.value })}>
            <option value="">{t("No supplier")}</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Deliver by")}>
          <Input type="date" value={order.expectedAt} onChange={(e) => onChange({ ...order, expectedAt: e.target.value })} />
        </Field>
        <Field label={t("Note")}>
          <Input value={order.note} maxLength={300} onChange={(e) => onChange({ ...order, note: e.target.value })} placeholder={t("e.g. Morning delivery please")} />
        </Field>
        {onRemove ? (
          <Button type="button" variant="ghost" icon={Trash2} onClick={onRemove} aria-label={t("Remove this order")} title={t("Remove this order")} />
        ) : null}
      </div>

      <div className="mt-4 space-y-2">
        {order.lines.length ? (
          <div className="hidden grid-cols-[24px_1fr_130px_130px_110px_28px] gap-2 px-1 text-[12px] font-medium text-muted sm:grid">
            <span />
            <span>{t("Item")}</span>
            <span>{t("Quantity")}</span>
            <span>{t("Unit cost")}</span>
            <span className="text-right">{t("Line total")}</span>
            <span />
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-line-strong py-6 text-center text-sm text-muted">{t("Add the items to order.")}</p>
        )}
        {order.lines.map((l) => {
          const item = byId.get(l.inventoryItemId);
          const clash = l.include && takenElsewhere?.has(l.inventoryItemId);
          return (
            <div
              key={l.key}
              className={cn(
                "grid grid-cols-[24px_1fr] items-start gap-2 rounded-lg border border-line p-2 sm:grid-cols-[24px_1fr_130px_130px_110px_28px] sm:border-0 sm:p-0",
                !l.include && "opacity-50",
              )}
            >
              <input
                type="checkbox"
                className="mt-2.5 size-4 accent-ink"
                checked={l.include}
                onChange={(e) => setLine(l.key, { include: e.target.checked })}
                aria-label={t("Include {name}", { name: item?.name ?? "" })}
              />
              <div className="min-w-0 pt-1.5">
                <p className="truncate text-sm font-medium">{item?.name ?? "?"}</p>
                <p className="text-[12px] text-muted">
                  {t("{qty} on hand", { qty: `${fmt.number(item?.quantity ?? 0, 2)} ${item?.unit ?? ""}` })}
                  {l.hint
                    ? ` · ${t("reorder at {a}, up to {b}", { a: fmt.number(l.hint.reorderLevel, 2), b: fmt.number(l.hint.target, 2) })}`
                    : ""}
                  {l.hint?.onOrder ? ` · ${t("{qty} already on order", { qty: fmt.number(l.hint.onOrder, 2) })}` : ""}
                </p>
                {clash ? <p className="text-[12px] text-warn">{t("Also on another order below")}</p> : null}
              </div>
              <div className="relative col-start-2 sm:col-start-auto">
                <Input
                  type="number"
                  step="any"
                  min="0"
                  aria-label={t("Quantity")}
                  value={l.quantity}
                  disabled={!l.include}
                  onChange={(e) => setLine(l.key, { quantity: e.target.value })}
                  className="pr-10"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-faint">{item?.unit}</span>
              </div>
              <Input
                type="number"
                step="any"
                min="0"
                aria-label={t("Unit cost")}
                className="col-start-2 sm:col-start-auto"
                value={l.unitCost}
                disabled={!l.include}
                onChange={(e) => setLine(l.key, { unitCost: e.target.value })}
              />
              <p className="num col-start-2 self-center text-sm sm:col-start-auto sm:text-right">{fmt.money(lineTotal(l))}</p>
              <button
                type="button"
                onClick={() => onChange({ ...order, lines: order.lines.filter((x) => x.key !== l.key) })}
                className="col-start-2 grid h-9 place-items-center text-faint hover:text-bad sm:col-start-auto"
                aria-label={t("Remove line")}
              >
                <X className="size-4" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <div className="flex items-center gap-2">
          <Plus className="size-4 text-faint" aria-hidden />
          <Select
            value=""
            onChange={(e) => addLine(e.target.value)}
            disabled={!free.length}
            aria-label={t("Add an item")}
            className="h-8 w-56 text-[13px]"
          >
            <option value="">{t("Add an item…")}</option>
            {[...free]
              .sort((a, b) => Number(b.supplierId === (order.supplierId || null)) - Number(a.supplierId === (order.supplierId || null)) || a.name.localeCompare(b.name))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </Select>
        </div>
        <p className="text-sm text-muted">
          {t("Estimated total")} <span className="num ml-1 font-semibold text-ink">{fmt.money(orderTotal(order))}</span>
        </p>
      </div>
    </div>
  );
}
