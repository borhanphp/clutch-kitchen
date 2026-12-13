"use client";

import { Plus, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useT } from "@/components/i18n-provider";
import { Button, Input, Select } from "@/components/ui";
import { grossUp } from "@/lib/stock-math";
import { fromStockUnits, preferredUnit, toStockUnits, unitOptions } from "@/lib/units";

export type StockOption = {
  id: string;
  name: string;
  unit: string;
  unitCost: number;
  trimLossPercent: number;
  isPrep: boolean;
};

// `unit` is the unit the amount is typed in (e.g. g); it is converted to the stock unit (e.g. kg) on save.
export type IngredientDraft = { inventoryItemId: string; amount: string; unit: string };

export function toDraft(stock: StockOption | undefined, inventoryItemId: string, quantity: number): IngredientDraft {
  const unit = preferredUnit(stock?.unit ?? "", quantity);
  // An amount of 0 shows as an empty box, not "0" to type after.
  return { inventoryItemId, amount: quantity ? String(fromStockUnits(quantity, unit)) : "", unit: unit.label };
}

/** The draft's amount in the stock item's own unit (0 when blank). */
export function draftQty(draft: IngredientDraft, stock: StockOption | undefined) {
  const options = unitOptions(stock?.unit ?? "");
  return toStockUnits(Number(draft.amount) || 0, options.find((o) => o.label === draft.unit) ?? options[0]);
}

/** Cost of the stock a draft takes, trimming loss included. */
export function draftCost(draft: IngredientDraft, stock: StockOption | undefined) {
  if (!stock) return 0;
  return grossUp(draftQty(draft, stock), stock.trimLossPercent) * stock.unitCost;
}

export function draftsInvalid(drafts: IngredientDraft[], stockById: Map<string, StockOption>) {
  return drafts.some((d) => !d.inventoryItemId || !(draftQty(d, stockById.get(d.inventoryItemId)) > 0));
}

/**
 * An editable list of "stock item + amount" lines, with per-line cost. Used for recipes,
 * add-on options and prep batches.
 */
export function IngredientRows({
  rows,
  onChange,
  stock,
  addLabel,
  emptyText,
  showCost = true,
}: {
  rows: IngredientDraft[];
  onChange: (rows: IngredientDraft[]) => void;
  stock: StockOption[];
  addLabel: string;
  emptyText: string;
  showCost?: boolean;
}) {
  const { fmt } = useApp();
  const t = useT();
  const stockById = new Map(stock.map((s) => [s.id, s]));
  const used = new Set(rows.map((r) => r.inventoryItemId));
  const set = (idx: number, patch: Partial<IngredientDraft>) => onChange(rows.map((x, i) => (i === idx ? { ...x, ...patch } : x)));

  return (
    <div>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong px-3 py-3 text-center text-[13px] text-muted">{emptyText}</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r, idx) => {
            const s = stockById.get(r.inventoryItemId);
            const options = unitOptions(s?.unit ?? "");
            return (
              <div key={idx}>
                <div className={showCost ? "grid grid-cols-[1fr_130px_80px_32px] items-center gap-2" : "grid grid-cols-[1fr_130px_32px] items-center gap-2"}>
                  <Select
                    value={r.inventoryItemId}
                    aria-label={t("Ingredient")}
                    onChange={(e) => set(idx, { inventoryItemId: e.target.value, unit: stockById.get(e.target.value)?.unit ?? "" })}
                  >
                    {stock
                      .filter((x) => x.id === r.inventoryItemId || !used.has(x.id))
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.isPrep ? `${x.name} (${t("prep")})` : x.name}
                        </option>
                      ))}
                  </Select>
                  <div className="relative">
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      placeholder={t("Qty")}
                      aria-label={t("Quantity used")}
                      value={r.amount}
                      onChange={(e) => set(idx, { amount: e.target.value })}
                      className={options.length > 1 ? "pr-14" : "pr-10"}
                    />
                    {options.length > 1 ? (
                      <select
                        aria-label={t("Unit")}
                        value={r.unit}
                        onChange={(e) => set(idx, { unit: e.target.value })}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded bg-transparent text-[12px] text-muted outline-none"
                      >
                        {options.map((o) => (
                          <option key={o.label} value={o.label}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-faint">{s?.unit}</span>
                    )}
                  </div>
                  {showCost ? <span className="num text-right text-[13px] text-muted">{fmt.money(draftCost(r, s))}</span> : null}
                  <button
                    type="button"
                    onClick={() => onChange(rows.filter((_, i) => i !== idx))}
                    className="grid place-items-center text-faint hover:text-bad"
                    aria-label={t("Remove ingredient")}
                  >
                    <X className="size-4" />
                  </button>
                </div>
                {s && s.trimLossPercent > 0 && draftQty(r, s) > 0 ? (
                  <p className="mt-0.5 pl-1 text-[11.5px] text-faint">
                    {t("{pct}% trim loss: {qty} leaves stock", {
                      pct: s.trimLossPercent,
                      qty: `${fmt.number(grossUp(draftQty(r, s), s.trimLossPercent), 3)} ${s.unit}`,
                    })}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        icon={Plus}
        className="mt-2"
        disabled={stock.length === used.size}
        onClick={() => {
          const next = stock.find((s) => !used.has(s.id));
          onChange([...rows, { inventoryItemId: next?.id ?? "", amount: "", unit: next?.unit ?? "" }]);
        }}
      >
        {addLabel}
      </Button>
    </div>
  );
}
