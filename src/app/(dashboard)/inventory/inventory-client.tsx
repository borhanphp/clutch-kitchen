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
    toast.success(`${item.name} restored`);
    router.refresh();
  }

  return (
    <div>
      <PageHeader
        title="Inventory"
        description="Stock on hand, valued at weighted average cost."
        actions={
          <>
            {can("reports:full") ? (
              <ButtonLink href="/reports/stock" icon={BarChart3}>
                Stock report
              </ButtonLink>
            ) : null}
            {can("inventory:usage") ? (
              <ButtonLink href="/manual-usage" icon={CookingPot}>
                Manual usage
              </ButtonLink>
            ) : null}
            {canEdit ? (
            <>
              <ButtonLink href="/purchases/new" icon={PackagePlus}>
                Receive delivery
              </ButtonLink>
              <Button icon={Plus} onClick={() => setEditing("new")}>
                Stock item
              </Button>
            </>
            ) : null}
          </>
        }
      />

      {filter !== "archived" ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Stat label="Stock value" value={fmt.money(value)} />
          <Stat label="Items tracked" value={String(items.length)} />
          <Stat label="At or below reorder level" value={String(lowCount)} sub={lowCount ? "Reorder soon" : "All good"} />
        </div>
      ) : null}

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Segmented
          active={filter}
          items={[
            { id: "all", label: "All", href: `${pathname}` },
            { id: "low", label: `Low stock${lowCount ? ` (${lowCount})` : ""}`, href: `${pathname}?filter=low` },
            { id: "archived", label: "Archived", href: `${pathname}?filter=archived` },
          ]}
        />
        <div className="relative sm:ml-auto sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items or suppliers" className="pl-9" aria-label="Search inventory" />
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title={filter === "low" ? "Nothing is running low" : filter === "archived" ? "No archived items" : "No stock items"}
          description={filter === "all" && !q ? "Add the ingredients you buy so recipes can deduct them." : undefined}
        />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>Item</th>
              <th className={th}>On hand</th>
              <th className={`${th} text-right`}>Unit cost</th>
              <th className={`${th} text-right`}>Value</th>
              <th className={th}>Status</th>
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
                      {item.supplierName ?? "No supplier"}
                      {item.usedIn ? ` · in ${item.usedIn} recipe(s)` : ""}
                    </p>
                  </td>
                  <td className={td}>
                    <p className="num">
                      {fmt.number(item.quantity, 3)} <span className="text-muted">{item.unit}</span>
                    </p>
                    <div className="mt-1 h-1 w-28 rounded-full bg-sunken" title={`Reorder at ${item.reorderLevel} ${item.unit}`}>
                      <div className={cn("h-full rounded-full", out ? "bg-bad" : low ? "bg-warn" : "bg-good")} style={{ width: `${Math.max(pct * 100, 3)}%` }} />
                    </div>
                  </td>
                  <td className={`${td} num text-right`}>{fmt.money(item.unitCost)}</td>
                  <td className={`${td} num text-right`}>{fmt.money(Math.max(item.quantity, 0) * item.unitCost)}</td>
                  <td className={td}>
                    {item.archived ? (
                      <Badge>Archived</Badge>
                    ) : out ? (
                      <Badge tone="bad">Out</Badge>
                    ) : low ? (
                      <Badge tone="warn">Low</Badge>
                    ) : (
                      <Badge tone="good">OK</Badge>
                    )}
                  </td>
                  <td className={`${td} text-right`}>
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" icon={History} onClick={() => setHistory(item)} aria-label={`History for ${item.name}`} />
                      {canEdit && !item.archived ? (
                        <>
                          <Button size="sm" variant="secondary" icon={SlidersHorizontal} onClick={() => setAdjusting(item)}>
                            Adjust
                          </Button>
                          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(item)} aria-label={`Edit ${item.name}`} />
                          <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setRemoving(item)} aria-label={`Remove ${item.name}`} />
                        </>
                      ) : null}
                      {canEdit && item.archived ? (
                        <Button size="sm" variant="secondary" icon={ArchiveRestore} onClick={() => restore(item)}>
                          Restore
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
        title={`Remove ${removing?.name}?`}
        description={
          removing?.usedIn
            ? `This item is used in ${removing.usedIn} recipe(s). Remove it from those recipes first.`
            : "Items with stock history are archived (and can be restored). Items with no history are deleted."
        }
        confirmLabel="Remove"
        danger
        onConfirm={async () => {
          if (!removing) return;
          const res = await api<{ archived: boolean }>(`/api/inventory/${removing.id}`, { method: "DELETE" });
          if (!res.ok) return toast.error(res.error);
          toast.success(res.data.archived ? `${removing.name} archived` : `${removing.name} deleted`);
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
    toast.success(item ? `${form.name} updated` : `${form.name} added`);
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={item ? `Edit ${item.name}` : "New stock item"}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} />
        </Field>
        <Field label="Unit" hint="kg, L, pcs, bottle…">
          <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} required maxLength={20} />
        </Field>
        {!item ? (
          <Field label="Opening quantity">
            <Input type="number" step="any" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          </Field>
        ) : (
          <Field label="On hand" hint="Use Adjust or Receive delivery to change stock.">
            <Input value={`${item.quantity} ${item.unit}`} disabled />
          </Field>
        )}
        <Field label="Unit cost" hint={item ? "Deliveries update this automatically." : undefined}>
          <Input type="number" step="any" min="0" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} required />
        </Field>
        <Field label="Reorder level">
          <Input type="number" step="any" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} required />
        </Field>
        <Field label="Preferred supplier" className="sm:col-span-2">
          <Select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
            <option value="">None</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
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
    toast.success(mode === "waste" ? `Logged ${n} ${item.unit} of ${item.name} as waste` : `${item.name} updated`);
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={`Adjust ${item.name}`} description={`Currently ${fmt.number(item.quantity, 3)} ${item.unit}`}>
      <form onSubmit={save}>
        <div className="grid grid-cols-3 rounded-lg bg-sunken p-0.5">
          {MODES.map((m) => (
            <button key={m.id} type="button" onClick={() => setMode(m.id)} className={cn("rounded-md py-1.5 text-[13px] font-medium", mode === m.id ? "bg-surface shadow-sm" : "text-muted")}>
              {m.label}
            </button>
          ))}
        </div>
        <Field
          className="mt-4"
          label={mode === "delta" ? `Change (${item.unit})` : mode === "count" ? `Counted quantity (${item.unit})` : `Wasted (${item.unit})`}
          hint={mode === "delta" ? "Use a negative number to remove stock." : mode === "waste" ? `Costed at ${fmt.money(item.unitCost)} per ${item.unit} and reported as a loss.` : "Sets stock to exactly this amount."}
        >
          <Input type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} required autoFocus />
        </Field>
        <Field className="mt-3" label={mode === "waste" ? "Reason" : "Note (optional)"}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={mode === "waste" ? "e.g. Spoiled, dropped, expired" : "e.g. Found extra in walk-in"} required={mode === "waste"} />
        </Field>
        {qty !== "" && !Number.isNaN(n) ? (
          <p className={cn("mt-3 text-[13px]", next < 0 ? "text-bad" : "text-muted")}>
            New level: <span className="num font-medium text-ink">{fmt.number(next, 3)} {item.unit}</span>
            {mode === "waste" && n > 0 ? ` · loss ${fmt.money(n * item.unitCost)}` : ""}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant={mode === "waste" ? "danger" : "primary"} disabled={busy || invalid}>
            {busy ? "Saving…" : mode === "waste" ? "Log waste" : "Save"}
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
  const [rows, setRows] = useState<Movement[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Movement[]>(`/api/inventory/${item.id}/movements`).then((res) => {
      if (res.ok) setRows(res.data);
      else setError(res.error);
    });
  }, [item.id]);

  return (
    <Modal open onClose={onClose} title={`${item.name} history`} description="Last 100 stock movements" size="lg">
      {error ? (
        <p className="text-sm text-bad">{error}</p>
      ) : rows === null ? (
        <p className="py-6 text-center text-sm text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">No movements recorded yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge tone={MOVEMENT_TONE[m.type]}>{enumLabel(m.type)}</Badge>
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
