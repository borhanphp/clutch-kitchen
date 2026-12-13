"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  ArchiveRestore,
  BarChart3,
  Boxes,
  CalendarClock,
  ClipboardCheck,
  CookingPot,
  History,
  ListChecks,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog, Modal } from "@/components/modal";
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Segmented,
  Select,
  Stat,
  TableWrap,
  tbodyRow,
  td,
  th,
  theadRow,
  type Tone,
} from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn, enumLabel } from "@/lib/format";
import { grossUp } from "@/lib/stock-math";
import { formatAmount } from "@/lib/units";
import { useT } from "@/components/i18n-provider";
import {
  IngredientRows,
  draftCost,
  draftQty,
  draftsInvalid,
  toDraft,
  type IngredientDraft,
  type StockOption,
} from "@/components/ingredient-rows";

type Item = {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  unitCost: number;
  reorderLevel: number;
  parLevel: number | null;
  shelfLifeDays: number | null;
  trimLossPercent: number;
  isPrep: boolean;
  batchYield: number | null;
  components: { inventoryItemId: string; quantityUsed: number }[];
  archived: boolean;
  supplierId: string | null;
  supplierName: string | null;
  usedIn: number;
  usedInPreps: number;
  usedInOptions: number;
};
type Supplier = { id: string; name: string };
type Stock = StockOption & { quantity: number };

export function InventoryClient({
  items,
  suppliers,
  stock,
  allowNegative,
  canEdit,
  filter,
  query,
  expiry,
}: {
  items: Item[];
  suppliers: Supplier[];
  stock: Stock[];
  allowNegative: boolean;
  expiry: { expired: number; soon: number; expiredValue: number };
  canEdit: boolean;
  filter: "all" | "low" | "archived";
  query: string;
}) {
  const pathname = usePathname();
  const toast = useToast();
  const { fmt, can } = useApp();
  const t = useT();
  const [q, setQ] = useState(query);
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [adjusting, setAdjusting] = useState<Item | null>(null);
  const [history, setHistory] = useState<Item | null>(null);
  const [removing, setRemoving] = useState<Item | null>(null);
  const [making, setMaking] = useState<Item | null>(null);

  const isLow = (i: Item) => i.quantity <= i.reorderLevel;
  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter(
      (i) =>
        (filter !== "low" || isLow(i)) &&
        (!needle || i.name.toLowerCase().includes(needle) || i.supplierName?.toLowerCase().includes(needle)),
    );
  }, [items, filter, q]);

  const value = items.filter((i) => !i.archived).reduce((s, i) => s + Math.max(i.quantity, 0) * i.unitCost, 0);
  const lowCount = items.filter((i) => !i.archived && isLow(i)).length;

  async function restore(item: Item) {
    const res = await api(`/api/inventory/${item.id}`, { method: "PATCH", body: { archived: false }, refresh: true });
    if (!res.ok) return toast.error(res.error);
    toast.success(t("{name} restored", { name: item.name }));
  }

  return (
    <div>
      <PageHeader
        title={t("Inventory")}
        description={t("Stock on hand, valued at weighted average cost.")}
        actions={
          <>
            {can("reports:full") ? (
              <ButtonLink href="/reports/stock" icon={BarChart3}>
                {t("Stock report")}
              </ButtonLink>
            ) : null}
            {can("inventory:usage") ? (
              <ButtonLink href="/manual-usage" icon={CookingPot}>
                {t("Manual usage")}
              </ButtonLink>
            ) : null}
            <ButtonLink href="/inventory/counts" icon={ClipboardCheck}>
              {t("Count history")}
            </ButtonLink>
            <ButtonLink href="/inventory/expiry" icon={CalendarClock}>
              {t("Expiry")}
            </ButtonLink>
            {canEdit ? (
            <>
              <ButtonLink href="/inventory/count" icon={ListChecks}>
                {t("Count stock")}
              </ButtonLink>
              <ButtonLink href="/purchases/new" icon={PackagePlus}>
                {t("Receive delivery")}
              </ButtonLink>
              <Button icon={Plus} onClick={() => setEditing("new")}>
                {t("Stock item")}
              </Button>
            </>
            ) : null}
          </>
        }
      />

      {filter !== "archived" ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label={t("Stock value")} value={fmt.money(value)} />
          <Stat label={t("Items tracked")} value={String(items.length)} />
          <Stat label={t("At or below reorder level")} value={String(lowCount)} sub={
              lowCount ? (
                canEdit ? (
                  <Link href="/purchases/orders/new" className="font-medium text-ember-600 hover:underline">
                    {t("Order these now")} →
                  </Link>
                ) : (
                  t("Reorder soon")
                )
              ) : (
                t("All good")
              )
            } />
          <Stat
            label={t("Expired or expiring soon")}
            value={String(expiry.expired + expiry.soon)}
            sub={
              expiry.expired + expiry.soon ? (
                <Link href="/inventory/expiry" className={cn("font-medium hover:underline", expiry.expired ? "text-bad" : "text-warn")}>
                  {expiry.expired
                    ? t("{n} expired, worth {amount}", { n: expiry.expired, amount: fmt.money(expiry.expiredValue) })
                    : t("{n} expiring soon", { n: expiry.soon })}{" "}
                  →
                </Link>
              ) : (
                t("Nothing expiring")
              )
            }
          />
        </div>
      ) : null}

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Segmented
          active={filter}
          items={[
            { id: "all", label: t("All"), href: `${pathname}` },
            { id: "low", label: `${t("Low stock")}${lowCount ? ` (${lowCount})` : ""}`, href: `${pathname}?filter=low` },
            { id: "archived", label: t("Archived"), href: `${pathname}?filter=archived` },
          ]}
        />
        <div className="relative sm:ml-auto sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search items or suppliers")} className="pl-9" aria-label={t("Search inventory")} />
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title={filter === "low" ? t("Nothing is running low") : filter === "archived" ? t("No archived items") : t("No stock items")}
          description={filter === "all" && !q ? t("Add the ingredients you buy so recipes can deduct them.") : undefined}
        />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Item")}</th>
              <th className={th}>{t("On hand")}</th>
              <th className={`${th} text-right`}>{t("Unit cost")}</th>
              <th className={`${th} text-right`}>{t("Value")}</th>
              <th className={th}>{t("Status")}</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {visible.map((item) => {
              const low = isLow(item);
              const out = item.quantity <= 0;
              const pct = item.reorderLevel > 0 ? Math.min(item.quantity / (item.reorderLevel * 2), 1) : 1;
              return (
                <tr key={item.id} className={tbodyRow}>
                  <td className={td}>
                    <p className="flex items-center gap-2 font-medium">
                      {item.name}
                      {item.isPrep ? <Badge tone="accent">{t("Prep")}</Badge> : null}
                    </p>
                    <p className="text-[12px] text-muted">
                      {item.isPrep
                        ? t("Made in-house · {qty} per batch", { qty: `${fmt.number(item.batchYield ?? 0, 3)} ${item.unit}` })
                        : (item.supplierName ?? t("No supplier"))}
                      {item.usedIn ? ` · ${t(item.usedIn === 1 ? "in {n} recipe" : "in {n} recipes", { n: item.usedIn })}` : ""}
                      {item.usedInPreps ? ` · ${t(item.usedInPreps === 1 ? "in {n} prep item" : "in {n} prep items", { n: item.usedInPreps })}` : ""}
                      {item.usedInOptions ? ` · ${t(item.usedInOptions === 1 ? "in {n} option" : "in {n} options", { n: item.usedInOptions })}` : ""}
                      {item.trimLossPercent > 0 ? ` · ${t("{pct}% trim loss", { pct: item.trimLossPercent })}` : ""}
                    </p>
                  </td>
                  <td className={td}>
                    <p className="num">
                      {fmt.number(item.quantity, 3)} <span className="text-muted">{item.unit}</span>
                    </p>
                    <div className="mt-1 h-1 w-28 rounded-full bg-sunken" title={t("Reorder at {qty}", { qty: `${item.reorderLevel} ${item.unit}` })}>
                      <div className={cn("h-full rounded-full", out ? "bg-bad" : low ? "bg-warn" : "bg-good")} style={{ width: `${Math.max(pct * 100, 3)}%` }} />
                    </div>
                  </td>
                  <td className={`${td} num text-right`}>{fmt.money(item.unitCost)}</td>
                  <td className={`${td} num text-right`}>{fmt.money(Math.max(item.quantity, 0) * item.unitCost)}</td>
                  <td className={td}>
                    {item.archived ? (
                      <Badge>{t("Archived")}</Badge>
                    ) : out ? (
                      <Badge tone="bad">{t("Out")}</Badge>
                    ) : low ? (
                      <Badge tone="warn">{t("Low")}</Badge>
                    ) : (
                      <Badge tone="good">{t("OK")}</Badge>
                    )}
                  </td>
                  <td className={`${td} text-right`}>
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" icon={History} onClick={() => setHistory(item)} aria-label={t("History for {name}", { name: item.name })} />
                      {item.isPrep && !item.archived && can("inventory:usage") ? (
                        <Button size="sm" variant="secondary" icon={CookingPot} onClick={() => setMaking(item)}>
                          {t("Make batch")}
                        </Button>
                      ) : null}
                      {canEdit && !item.archived ? (
                        <>
                          <Button size="sm" variant="secondary" icon={SlidersHorizontal} onClick={() => setAdjusting(item)}>
                            {t("Adjust")}
                          </Button>
                          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(item)} aria-label={t("Edit {name}", { name: item.name })} />
                          <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setRemoving(item)} aria-label={t("Remove {name}", { name: item.name })} />
                        </>
                      ) : null}
                      {canEdit && item.archived ? (
                        <Button size="sm" variant="secondary" icon={ArchiveRestore} onClick={() => restore(item)}>
                          {t("Restore")}
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}

      {editing ? (
        <ItemModal
          item={editing === "new" ? null : editing}
          suppliers={suppliers}
          stock={stock}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
          }}
        />
      ) : null}
      {adjusting ? (
        <AdjustModal
          item={adjusting}
          onClose={() => setAdjusting(null)}
          onSaved={() => {
            setAdjusting(null);
          }}
        />
      ) : null}
      {history ? <HistoryModal item={history} onClose={() => setHistory(null)} /> : null}
      {making ? (
        <MakeBatchModal
          item={making}
          stock={stock}
          allowNegative={allowNegative}
          onClose={() => setMaking(null)}
          onSaved={() => {
            setMaking(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t("Remove {name}?", { name: removing?.name ?? "" })}
        description={
          removing && removing.usedIn + removing.usedInPreps + removing.usedInOptions > 0
            ? t("This item is still used in recipes, prep items or dish options ({n} in all). Remove it from those first.", {
                n: removing.usedIn + removing.usedInPreps + removing.usedInOptions,
              })
            : t("Items with stock history are archived (and can be restored). Items with no history are deleted.")
        }
        confirmLabel={t("Remove")}
        danger
        onConfirm={async () => {
          if (!removing) return;
          const res = await api<{ archived: boolean }>(`/api/inventory/${removing.id}`, { method: "DELETE", refresh: true });
          if (!res.ok) return toast.error(res.error);
          toast.success(res.data.archived ? t("{name} archived", { name: removing.name }) : t("{name} deleted", { name: removing.name }));
          setRemoving(null);
        }}
      />
    </div>
  );
}

function ItemModal({
  item,
  suppliers,
  stock,
  onClose,
  onSaved,
}: {
  item: Item | null;
  suppliers: Supplier[];
  stock: Stock[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { fmt } = useApp();
  const t = useT();
  const [form, setForm] = useState({
    name: item?.name ?? "",
    unit: item?.unit ?? "pcs",
    quantity: "0",
    unitCost: item ? String(item.unitCost) : "",
    reorderLevel: item ? String(item.reorderLevel) : "",
    parLevel: item?.parLevel != null ? String(item.parLevel) : "",
    shelfLifeDays: item?.shelfLifeDays != null ? String(item.shelfLifeDays) : "",
    trimLossPercent: item?.trimLossPercent ? String(item.trimLossPercent) : "",
    supplierId: item?.supplierId ?? "",
  });
  // Batch ingredients are raw stock only: never another prep item, and never this item.
  const ingredients = useMemo(() => stock.filter((s) => !s.isPrep && s.id !== item?.id), [stock, item]);
  const stockById = useMemo(() => new Map(stock.map((s) => [s.id, s])), [stock]);
  const [isPrep, setIsPrep] = useState(item?.isPrep ?? false);
  const [batchYield, setBatchYield] = useState(item?.batchYield ? String(item.batchYield) : "");
  const [components, setComponents] = useState<IngredientDraft[]>(
    () => item?.components.map((c) => toDraft(stockById.get(c.inventoryItemId), c.inventoryItemId, c.quantityUsed)) ?? [],
  );
  const [busy, setBusy] = useState(false);

  const yieldQty = Number(batchYield) || 0;
  const batchCost = components.reduce((s, c) => s + draftCost(c, stockById.get(c.inventoryItemId)), 0);
  const costPerUnit = yieldQty > 0 ? batchCost / yieldQty : 0;
  // Something that is already a batch ingredient elsewhere cannot become a prep item itself.
  const canBePrep = !item || item.usedInPreps === 0;
  const prepInvalid = isPrep && (!(yieldQty > 0) || components.length === 0 || draftsInvalid(components, stockById));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const prep = isPrep
      ? {
          batchYield: yieldQty,
          components: components.map((c) => ({
            inventoryItemId: c.inventoryItemId,
            quantityUsed: draftQty(c, stockById.get(c.inventoryItemId)),
          })),
        }
      : null;
    const base = {
      name: form.name,
      unit: form.unit,
      unitCost: isPrep && !item ? Math.round(costPerUnit * 10_000) / 10_000 : Number(form.unitCost) || 0,
      reorderLevel: Number(form.reorderLevel) || 0,
      parLevel: isPrep || form.parLevel.trim() === "" ? null : Number(form.parLevel),
      shelfLifeDays: form.shelfLifeDays.trim() === "" ? null : Math.max(0, Math.round(Number(form.shelfLifeDays) || 0)),
      trimLossPercent: Number(form.trimLossPercent) || 0,
      supplierId: isPrep ? null : form.supplierId || null,
      // Only send prep changes when they matter, so editing a plain item never touches batches.
      ...(isPrep || item?.isPrep ? { prep } : {}),
    };
    const res = item
      ? await api(`/api/inventory/${item.id}`, { method: "PATCH", body: base, refresh: true })
      : await api("/api/inventory", { body: { ...base, quantity: Number(form.quantity) || 0 }, refresh: true });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(item ? t("{name} updated", { name: form.name }) : t("{name} added", { name: form.name }));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={item ? t("Edit {name}", { name: item.name }) : t("New stock item")} size={isPrep ? "lg" : undefined}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Name")} className="sm:col-span-2">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} />
        </Field>
        <Field label={t("Unit")} hint={t("kg, L, pcs, bottle…")}>
          <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} required maxLength={20} />
        </Field>
        {!item ? (
          <Field label={t("Opening quantity")}>
            <Input type="number" step="any" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          </Field>
        ) : (
          <Field label={t("On hand")} hint={t("Use Adjust or Receive delivery to change stock.")}>
            <Input value={`${item.quantity} ${item.unit}`} disabled />
          </Field>
        )}
        {isPrep && !item ? (
          <Field label={t("Unit cost")} hint={t("Worked out from the batch ingredients.")}>
            <Input value={fmt.money(costPerUnit)} disabled />
          </Field>
        ) : (
          <Field label={t("Unit cost")} hint={item ? (isPrep ? t("Each batch made updates this automatically.") : t("Deliveries update this automatically.")) : undefined}>
            <Input type="number" step="any" min="0" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} required />
          </Field>
        )}
        <Field label={t("Reorder level")}>
          <Input type="number" step="any" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} required />
        </Field>
        {!isPrep ? (
          <Field label={t("Order up to")} hint={t("When reordering, top stock up to this. Empty: twice the reorder level.")}>
            <Input
              type="number"
              step="any"
              min="0"
              placeholder={form.reorderLevel ? String((Number(form.reorderLevel) || 0) * 2) : ""}
              value={form.parLevel}
              onChange={(e) => setForm({ ...form, parLevel: e.target.value })}
            />
          </Field>
        ) : null}
        <Field label={t("Shelf life (days)")} hint={isPrep ? t("How long a batch keeps. Sets its expiry date when made.") : t("How long it keeps once delivered. Fills in the expiry date on deliveries. Empty: no expiry.")}>
          <Input type="number" step="1" min="0" max="3650" value={form.shelfLifeDays} onChange={(e) => setForm({ ...form, shelfLifeDays: e.target.value })} />
        </Field>
        <Field label={t("Trim loss %")} hint={t("Share lost when peeling or trimming. Recipes list the usable amount; stock is reduced by more.")}>
          <Input type="number" step="any" min="0" max="95" placeholder="0" value={form.trimLossPercent} onChange={(e) => setForm({ ...form, trimLossPercent: e.target.value })} />
        </Field>
        {!isPrep ? (
          <Field label={t("Preferred supplier")}>
            <Select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
              <option value="">{t("None")}</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <label className={cn("flex items-start gap-2.5 rounded-lg border border-line p-3 sm:col-span-2", canBePrep ? "cursor-pointer" : "opacity-60")}>
          <input type="checkbox" className="mt-0.5" checked={isPrep} disabled={!canBePrep} onChange={(e) => setIsPrep(e.target.checked)} />
          <span>
            <span className="block text-[14px] font-medium">{t("Made in-house (prep item)")}</span>
            <span className="block text-[12.5px] text-muted">
              {canBePrep
                ? t("For sauces, dough or marinades made in batches. Making a batch takes its ingredients out of stock and adds this item.")
                : t("This item is an ingredient of another prep item, so it cannot be a prep item itself.")}
            </span>
          </span>
        </label>

        {isPrep ? (
          <div className="sm:col-span-2">
            <Field label={`${t("One batch makes")} (${form.unit || "…"})`} className="max-w-56">
              <Input type="number" step="any" min="0" value={batchYield} onChange={(e) => setBatchYield(e.target.value)} required placeholder={t("e.g. 2")} />
            </Field>
            <h3 className="mb-1 mt-3 text-[14px] font-semibold">{t("Batch ingredients")}</h3>
            <p className="mb-2 text-[12.5px] text-muted">{t("What one batch uses. Only raw stock items can go in a batch.")}</p>
            <IngredientRows
              rows={components}
              onChange={setComponents}
              stock={ingredients}
              addLabel={t("Ingredient")}
              emptyText={t("Add what goes into one batch.")}
            />
            <p className="mt-2 text-[12.5px] text-muted">
              {t("Batch cost {cost} · {per} per {unit}", { cost: fmt.money(batchCost), per: fmt.money(costPerUnit), unit: form.unit })}
            </p>
          </div>
        ) : null}

        <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy || prepInvalid}>
            {busy ? t("Saving…") : t("Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function MakeBatchModal({
  item,
  stock,
  allowNegative,
  onClose,
  onSaved,
}: {
  item: Item;
  stock: Stock[];
  allowNegative: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { fmt } = useApp();
  const t = useT();
  const stockById = useMemo(() => new Map(stock.map((s) => [s.id, s])), [stock]);
  const [batches, setBatches] = useState("1");
  const [produced, setProduced] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const n = Number(batches);
  const valid = batches !== "" && n > 0;
  const expected = valid ? n * (item.batchYield ?? 0) : 0;
  const rows = item.components.map((c) => {
    const s = stockById.get(c.inventoryItemId);
    const used = valid ? grossUp(c.quantityUsed * n, s?.trimLossPercent ?? 0) : 0;
    return { ...c, name: s?.name ?? "", unit: s?.unit ?? "", onHand: s?.quantity ?? 0, used, cost: used * (s?.unitCost ?? 0) };
  });
  const short = rows.filter((r) => r.used > r.onHand + 1e-9);
  const blocked = short.length > 0 && !allowNegative;
  const cost = rows.reduce((s, r) => s + r.cost, 0);
  const out = Number(produced) > 0 ? Number(produced) : expected;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api(`/api/inventory/${item.id}/prep`, {
      body: { batches: n, produced: Number(produced) > 0 ? Number(produced) : undefined, note: note || undefined },
      refresh: true,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Made {qty} of {name}", { qty: `${fmt.number(out, 3)} ${item.unit}`, name: item.name }));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={t("Make {name}", { name: item.name })} description={t("One batch makes {qty}", { qty: `${fmt.number(item.batchYield ?? 0, 3)} ${item.unit}` })} size="lg">
      <form onSubmit={save}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Batches made")}>
            <Input type="number" step="any" min="0" value={batches} onChange={(e) => setBatches(e.target.value)} required autoFocus />
          </Field>
          <Field label={`${t("Actual amount made")} (${item.unit})`} hint={t("Leave blank if it came out as expected ({qty}).", { qty: `${fmt.number(expected, 3)} ${item.unit}` })}>
            <Input type="number" step="any" min="0" value={produced} onChange={(e) => setProduced(e.target.value)} placeholder={fmt.number(expected, 3)} />
          </Field>
          <Field label={t("Note (optional)")} className="sm:col-span-2">
            <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          </Field>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className={theadRow}>
                <th className={th}>{t("Ingredient")}</th>
                <th className={`${th} text-right`}>{t("Used")}</th>
                <th className={`${th} text-right`}>{t("In stock")}</th>
                <th className={`${th} text-right`}>{t("Left after")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.inventoryItemId} className={tbodyRow}>
                  <td className={`${td} font-medium`}>{r.name}</td>
                  <td className={`${td} num text-right`}>{valid ? formatAmount(r.used, r.unit, fmt.number) : "–"}</td>
                  <td className={`${td} num text-right text-muted`}>
                    {fmt.number(r.onHand, 3)} {r.unit}
                  </td>
                  <td className={cn(td, "num text-right font-medium", r.onHand - r.used < 0 ? "text-bad" : "text-ink")}>
                    {valid ? `${fmt.number(r.onHand - r.used, 3)} ${r.unit}` : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {valid ? (
          <p className="mt-3 text-[13px] text-muted">
            {t("Ingredients cost {cost}, so {name} costs {per} per {unit}.", {
              cost: fmt.money(cost),
              name: item.name,
              per: fmt.money(out > 0 ? cost / out : 0),
              unit: item.unit,
            })}
          </p>
        ) : null}
        {short.length ? (
          <p className={cn("mt-2 text-[13px]", blocked ? "text-bad" : "text-warn")}>
            {t("Not enough {names} in stock.", { names: short.map((r) => r.name).join(", ") })}
          </p>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy || !valid || blocked}>
            {busy ? t("Saving…") : t("Make batch")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

const MODES = [
  { id: "delta", label: "Add / remove" },
  { id: "count", label: "Stock count" },
  { id: "waste", label: "Waste" },
] as const;

function AdjustModal({ item, onClose, onSaved }: { item: Item; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { fmt } = useApp();
  const t = useT();
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("delta");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const n = Number(qty);
  const next = mode === "count" ? n : mode === "waste" ? item.quantity - n : item.quantity + n;
  const invalid =
    qty === "" || Number.isNaN(n) || (mode === "delta" && n === 0) || (mode !== "delta" && n < 0) || (mode === "waste" && (n <= 0 || note.trim().length < 2));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api(`/api/inventory/${item.id}/adjust`, { body: { mode, quantity: n, note: note || undefined }, refresh: true });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(mode === "waste" ? t("Logged {qty} of {name} as waste", { qty: `${n} ${item.unit}`, name: item.name }) : t("{name} updated", { name: item.name }));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={t("Adjust {name}", { name: item.name })} description={t("Currently {qty}", { qty: `${fmt.number(item.quantity, 3)} ${item.unit}` })}>
      <form onSubmit={save}>
        <div className="grid grid-cols-3 rounded-lg bg-sunken p-0.5">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              // The number means something else on each tab (-50 to remove, 50 wasted, 50 counted): start over.
              onClick={() => {
                if (m.id !== mode) setQty("");
                setMode(m.id);
              }}
              className={cn("rounded-md py-1.5 text-[13px] font-medium", mode === m.id ? "bg-surface shadow-sm" : "text-muted")}
            >
              {t(m.label)}
            </button>
          ))}
        </div>
        <Field
          className="mt-4"
          label={`${mode === "delta" ? t("Quantity change") : mode === "count" ? t("Counted quantity") : t("Wasted")} (${item.unit})`}
          hint={mode === "delta" ? t("Use a negative number to remove stock.") : mode === "waste" ? t("Costed at {cost} per {unit} and reported as a loss.", { cost: fmt.money(item.unitCost), unit: item.unit }) : t("Sets stock to exactly this amount.")}
        >
          <Input type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} required autoFocus />
        </Field>
        <Field className="mt-3" label={mode === "waste" ? t("Reason") : t("Note (optional)")}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={mode === "waste" ? t("e.g. Spoiled, dropped, expired") : t("e.g. Found extra in walk-in")} required={mode === "waste"} />
        </Field>
        {qty !== "" && !Number.isNaN(n) && (mode === "delta" || n >= 0) ? (
          <p className={cn("mt-3 text-[13px]", next < 0 ? "text-bad" : "text-muted")}>
            {t("New level:")} <span className="num font-medium text-ink">{fmt.number(next, 3)} {item.unit}</span>
            {mode === "waste" && n > 0 ? ` · ${t("loss {amount}", { amount: fmt.money(n * item.unitCost) })}` : ""}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" variant={mode === "waste" ? "danger" : "primary"} disabled={busy || invalid}>
            {busy ? t("Saving…") : mode === "waste" ? t("Log waste") : t("Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

type Movement = {
  id: string;
  type: string;
  quantity: number;
  unitCost: number;
  note: string | null;
  user: string | null;
  supplier: string | null;
  createdAt: string;
};

const MOVEMENT_TONE: Record<string, Tone> = {
  PURCHASE: "good",
  SALE: "neutral",
  ADJUSTMENT: "info",
  WASTE: "bad",
  VOID_RETURN: "warn",
  USAGE: "accent",
  COUNT: "info",
  PREP_IN: "good",
  PREP_OUT: "accent",
  TRANSFER_IN: "good",
  TRANSFER_OUT: "warn",
};

const MOVEMENT_LABEL: Record<string, string> = {
  USAGE: "Manual usage",
  COUNT: "Stock count",
  PREP_IN: "Prep made",
  PREP_OUT: "Used in prep",
  TRANSFER_IN: "Transfer in",
  TRANSFER_OUT: "Transfer out",
};

function HistoryModal({ item, onClose }: { item: Item; onClose: () => void }) {
  const { fmt } = useApp();
  const t = useT();
  const [rows, setRows] = useState<Movement[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Movement[]>(`/api/inventory/${item.id}/movements`).then((res) => {
      if (res.ok) setRows(res.data);
      else setError(res.error);
    });
  }, [item.id]);

  return (
    <Modal open onClose={onClose} title={t("{name} history", { name: item.name })} description={t("Last 100 stock movements")} size="lg">
      {error ? (
        <p className="text-sm text-bad">{error}</p>
      ) : rows === null ? (
        <p className="py-6 text-center text-sm text-muted">{t("Loading…")}</p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{t("No movements recorded yet.")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge tone={MOVEMENT_TONE[m.type]}>{t(MOVEMENT_LABEL[m.type] ?? enumLabel(m.type))}</Badge>
                  <span className="truncate text-muted">{m.note ?? ""}</span>
                </div>
                <p className="mt-0.5 text-[12px] text-faint">
                  {fmt.dateTime(m.createdAt)}
                  {m.user ? ` · ${m.user}` : ""}
                  {m.supplier ? ` · ${m.supplier}` : ""}
                </p>
              </div>
              <div className="text-right">
                <p className={cn("num font-medium", m.quantity > 0 ? "text-good" : "text-ink")}>
                  {m.quantity > 0 ? "+" : ""}
                  {fmt.number(m.quantity, 3)} {item.unit}
                </p>
                <p className="num text-[12px] text-faint">@ {fmt.money(m.unitCost)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
