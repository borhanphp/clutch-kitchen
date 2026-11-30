"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArchiveRestore,
  BarChart3,
  Boxes,
  CookingPot,
  History,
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
import { useT } from "@/components/i18n-provider";

type Item = {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  unitCost: number;
  reorderLevel: number;
  archived: boolean;
  supplierId: string | null;
  supplierName: string | null;
  usedIn: number;
};
type Supplier = { id: string; name: string };

export function InventoryClient({
  items,
  suppliers,
  canEdit,
  filter,
  query,
}: {
  items: Item[];
  suppliers: Supplier[];
  canEdit: boolean;
  filter: "all" | "low" | "archived";
  query: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { fmt, can } = useApp();
  const t = useT();
  const [q, setQ] = useState(query);
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [adjusting, setAdjusting] = useState<Item | null>(null);
  const [history, setHistory] = useState<Item | null>(null);
  const [removing, setRemoving] = useState<Item | null>(null);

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
    const res = await api(`/api/inventory/${item.id}`, { method: "PATCH", body: { archived: false } });
    if (!res.ok) return toast.error(res.error);
    toast.success(t("{name} restored", { name: item.name }));
    router.refresh();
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
            {canEdit ? (
            <>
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
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Stat label={t("Stock value")} value={fmt.money(value)} />
          <Stat label={t("Items tracked")} value={String(items.length)} />
          <Stat label={t("At or below reorder level")} value={String(lowCount)} sub={lowCount ? t("Reorder soon") : t("All good")} />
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
                    <p className="font-medium">{item.name}</p>
                    <p className="text-[12px] text-muted">
                      {item.supplierName ?? t("No supplier")}
                      {item.usedIn ? ` · ${t("in {n} recipe(s)", { n: item.usedIn })}` : ""}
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
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
      {adjusting ? (
        <AdjustModal
          item={adjusting}
          onClose={() => setAdjusting(null)}
          onSaved={() => {
            setAdjusting(null);
            router.refresh();
          }}
        />
      ) : null}
      {history ? <HistoryModal item={history} onClose={() => setHistory(null)} /> : null}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t("Remove {name}?", { name: removing?.name ?? "" })}
        description={
          removing?.usedIn
            ? t("This item is used in {n} recipe(s). Remove it from those recipes first.", { n: removing.usedIn })
            : t("Items with stock history are archived (and can be restored). Items with no history are deleted.")
        }
        confirmLabel={t("Remove")}
        danger
        onConfirm={async () => {
          if (!removing) return;
          const res = await api<{ archived: boolean }>(`/api/inventory/${removing.id}`, { method: "DELETE" });
          if (!res.ok) return toast.error(res.error);
          toast.success(res.data.archived ? t("{name} archived", { name: removing.name }) : t("{name} deleted", { name: removing.name }));
          setRemoving(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function ItemModal({
  item,
  suppliers,
  onClose,
  onSaved,
}: {
  item: Item | null;
  suppliers: Supplier[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const t = useT();
  const [form, setForm] = useState({
    name: item?.name ?? "",
    unit: item?.unit ?? "pcs",
    quantity: "0",
    unitCost: item ? String(item.unitCost) : "",
    reorderLevel: item ? String(item.reorderLevel) : "",
    supplierId: item?.supplierId ?? "",
  });
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const base = {
      name: form.name,
      unit: form.unit,
      unitCost: Number(form.unitCost) || 0,
      reorderLevel: Number(form.reorderLevel) || 0,
      supplierId: form.supplierId || null,
    };
    const res = item
      ? await api(`/api/inventory/${item.id}`, { method: "PATCH", body: base })
      : await api("/api/inventory", { body: { ...base, quantity: Number(form.quantity) || 0 } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(item ? t("{name} updated", { name: form.name }) : t("{name} added", { name: form.name }));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={item ? t("Edit {name}", { name: item.name }) : t("New stock item")}>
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
        <Field label={t("Unit cost")} hint={item ? t("Deliveries update this automatically.") : undefined}>
          <Input type="number" step="any" min="0" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} required />
        </Field>
        <Field label={t("Reorder level")}>
          <Input type="number" step="any" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} required />
        </Field>
        <Field label={t("Preferred supplier")} className="sm:col-span-2">
          <Select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
            <option value="">{t("None")}</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t("Saving…") : t("Save")}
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
    const res = await api(`/api/inventory/${item.id}/adjust`, { body: { mode, quantity: n, note: note || undefined } });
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
            <button key={m.id} type="button" onClick={() => setMode(m.id)} className={cn("rounded-md py-1.5 text-[13px] font-medium", mode === m.id ? "bg-surface shadow-sm" : "text-muted")}>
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
        {qty !== "" && !Number.isNaN(n) ? (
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
                  <Badge tone={MOVEMENT_TONE[m.type]}>{t(m.type === "USAGE" ? "Manual usage" : enumLabel(m.type))}</Badge>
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
