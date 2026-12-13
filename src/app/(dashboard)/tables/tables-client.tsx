"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BellRing, ChefHat, Pencil, Plus, Settings2, Trash2, Users } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Button, EmptyState, Field, Input, PageHeader } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import type { FloorTable } from "@/lib/tables";
import { useT } from "@/components/i18n-provider";

const REFRESH_MS = 15_000;
// A table that has been seated this long without paying gets flagged.
const LONG_MINUTES = 90;

export function TablesClient({ tables, canEdit }: { tables: FloorTable[]; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const { fmt } = useApp();
  const t = useT();
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<FloorTable | "new" | null>(null);
  const [removing, setRemoving] = useState<FloorTable | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Other tills open and close tabs; keep the floor current while it is on screen.
  useEffect(() => {
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
      setNow(Date.now());
    }, REFRESH_MS);
    return () => clearInterval(poll);
  }, [router]);

  const areas = useMemo(() => {
    const map = new Map<string, FloorTable[]>();
    for (const tb of tables) {
      const key = tb.area ?? "";
      map.set(key, [...(map.get(key) ?? []), tb]);
    }
    return [...map];
  }, [tables]);
  const busy = tables.filter((tb) => tb.tab).length;
  const owed = tables.reduce((s, tb) => s + (tb.tab?.total ?? 0), 0);

  return (
    <div>
      <PageHeader
        title={t("Tables")}
        description={
          tables.length
            ? t("{busy} of {total} tables seated · {amount} on open tabs", { busy, total: tables.length, amount: fmt.money(owed) })
            : t("Set up your tables to seat guests and run tabs.")
        }
        actions={
          canEdit ? (
            <>
              {tables.length ? (
                <Button variant={editMode ? "primary" : "secondary"} icon={Settings2} onClick={() => setEditMode((v) => !v)}>
                  {editMode ? t("Done") : t("Edit tables")}
                </Button>
              ) : null}
              <Button icon={Plus} onClick={() => setEditing("new")}>
                {t("Table")}
              </Button>
            </>
          ) : null
        }
      />

      {tables.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t("No tables yet")}
          description={canEdit ? t("Add your tables, e.g. T1 to T12, grouped by area like Inside or Rooftop.") : t("Ask a manager to add the tables.")}
          action={canEdit ? <Button onClick={() => setEditing("new")}>{t("Add a table")}</Button> : null}
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-4 text-[12.5px] text-muted">
            <Legend className="border-line bg-surface" label={t("Free")} />
            <Legend className="border-ember-500 bg-ember-50" label={t("Seated")} />
            <Legend className="border-good bg-good-bg" label={t("Food ready to serve")} />
          </div>
          {areas.map(([area, list]) => (
            <section key={area || "_"}>
              {areas.length > 1 || area ? (
                <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">{area || t("Other")}</h2>
              ) : null}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
                {list.map((tb) => {
                  const mins = tb.tab ? Math.max(Math.floor((now - new Date(tb.tab.openedAt).getTime()) / 60_000), 0) : 0;
                  const card = (
                    <div
                      className={cn(
                        "flex h-full min-h-[118px] flex-col justify-between rounded-xl border-2 p-3.5 shadow-card transition",
                        !tb.tab
                          ? "border-line bg-surface hover:border-line-strong"
                          : tb.tab.ready
                            ? "border-good bg-good-bg"
                            : "border-ember-500 bg-ember-50",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[20px] font-semibold tracking-tight">{tb.name}</p>
                        <span className="flex items-center gap-1 text-[12px] text-muted">
                          <Users className="size-3.5" aria-hidden />
                          {tb.seats}
                        </span>
                      </div>
                      {tb.tab ? (
                        <div className="mt-2 text-[12.5px]">
                          <p className="num font-semibold text-ink">{fmt.money(tb.tab.total)}</p>
                          <p className="num text-muted">
                            #{tb.tab.orderNumber} · {t(tb.tab.items === 1 ? "{n} item" : "{n} items", { n: tb.tab.items })} ·{" "}
                            <span className={mins >= LONG_MINUTES ? "font-medium text-warn" : ""}>{t("{n}m", { n: mins })}</span>
                          </p>
                          {tb.tab.ready ? (
                            <p className="mt-1 flex items-center gap-1 font-medium text-good">
                              <BellRing className="size-3.5" aria-hidden /> {t("Ready to serve")}
                            </p>
                          ) : tb.tab.cooking ? (
                            <p className="mt-1 flex items-center gap-1 text-ember-700">
                              <ChefHat className="size-3.5" aria-hidden /> {t("In the kitchen")}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <p className="mt-2 text-[12.5px] text-faint">{t("Free")}</p>
                      )}
                    </div>
                  );
                  if (editMode) {
                    return (
                      <div key={tb.id} className="relative">
                        {card}
                        <div className="absolute right-2 bottom-2 flex gap-1">
                          <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(tb)} aria-label={t("Edit {name}", { name: tb.name })} />
                          <Button size="sm" variant="secondary" icon={Trash2} onClick={() => setRemoving(tb)} aria-label={t("Remove {name}", { name: tb.name })} />
                        </div>
                      </div>
                    );
                  }
                  return (
                    <Link
                      key={tb.id}
                      href={tb.tab ? `/pos?order=${tb.tab.id}` : `/pos?table=${tb.id}`}
                      className="block active:scale-[0.98]"
                      aria-label={tb.tab ? t("Open tab on {name}", { name: tb.name }) : t("Seat guests at {name}", { name: tb.name })}
                    >
                      {card}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {editing ? (
        <TableModal
          table={editing === "new" ? null : editing}
          areas={[...new Set(tables.map((tb) => tb.area).filter((a): a is string => !!a))]}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t("Remove {name}?", { name: removing?.name ?? "" })}
        description={t("Past orders keep their table name.")}
        confirmLabel={t("Remove")}
        danger
        onConfirm={async () => {
          if (!removing) return;
          const res = await api(`/api/tables/${removing.id}`, { method: "DELETE", refresh: true });
          if (!res.ok) return toast.error(res.error);
          toast.success(t("{name} removed", { name: removing.name }));
          setRemoving(null);
        }}
      />
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-3 rounded border-2", className)} aria-hidden />
      {label}
    </span>
  );
}

function TableModal({
  table,
  areas,
  onClose,
  onSaved,
}: {
  table: FloorTable | null;
  areas: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const t = useT();
  const [form, setForm] = useState({
    name: table?.name ?? "",
    seats: String(table?.seats ?? 4),
    area: table?.area ?? "",
    sortOrder: table ? String(table.sortOrder) : "",
  });
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = {
      name: form.name,
      seats: Number(form.seats) || 4,
      area: form.area.trim() || null,
      sortOrder: form.sortOrder === "" ? undefined : Number(form.sortOrder),
    };
    const res = table ? await api(`/api/tables/${table.id}`, { method: "PATCH", body, refresh: true }) : await api("/api/tables", { body, refresh: true });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(table ? t("{name} updated", { name: form.name }) : t("{name} added", { name: form.name }));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={table ? t("Edit {name}", { name: table.name }) : t("New table")} size="sm">
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Name")}>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={20} placeholder={t("e.g. T4")} autoFocus />
        </Field>
        <Field label={t("Seats")}>
          <Input type="number" min="1" max="100" step="1" value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} required />
        </Field>
        <Field label={t("Area (optional)")} className="sm:col-span-2">
          <Input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} maxLength={40} placeholder={t("e.g. Rooftop")} list="table-areas" />
          <datalist id="table-areas">
            {areas.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </Field>
        <Field label={t("Display order")} hint={t("Lower numbers appear first.")} className="sm:col-span-2">
          <Input type="number" min="0" step="1" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
        </Field>
        <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy || !form.name.trim()}>
            {busy ? t("Saving…") : t("Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
