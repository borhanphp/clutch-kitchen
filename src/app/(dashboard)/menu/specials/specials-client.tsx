"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Clock, Pencil, Plus, Trash2, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Badge, Button, ButtonLink, Card, EmptyState, Field, Input, PageHeader, Select, type Tone } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import { clockIn, daysLabel, ruleActiveAt, type PriceRuleDef } from "@/lib/price-rules";

type Special = PriceRuleDef & { active: boolean; branchId: string | null; branchName: string | null };
type MenuCategory = { id: string; name: string; items: { id: string; name: string; price: number }[] };

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "19:00" → "7:00 PM" in the restaurant's locale. */
function clockLabel(hhmm: string, locale: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2000, 0, 1, h, m)));
}

export function SpecialsClient({ specials, categories, canEdit }: { specials: Special[]; categories: MenuCategory[]; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { fmt, settings } = useApp();
  const [editing, setEditing] = useState<Special | "new" | null>(null);
  const [deleting, setDeleting] = useState<Special | null>(null);
  const itemById = useMemo(() => new Map(categories.flatMap((c) => c.items).map((i) => [i.id, i])), [categories]);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const clock = clockIn(settings.timezone);
  const dayNames = DAY_NAMES.map((d) => t(d));

  const status = (s: Special): { label: string; tone: Tone } => {
    if (!s.active) return { label: t("Off"), tone: "neutral" };
    if (s.endsOn && s.endsOn < clock.ymd) return { label: t("Ended"), tone: "neutral" };
    if (ruleActiveAt(s, clock)) return { label: t("Running now"), tone: "good" };
    if (s.startsOn && s.startsOn > clock.ymd) return { label: t("Starts {date}", { date: fmt.calendarDate(s.startsOn) }), tone: "info" };
    return { label: t("Scheduled"), tone: "info" };
  };

  const when = (s: Special) => {
    const days = daysLabel(s.days, dayNames) ?? t("Every day");
    const hours = s.start === s.end ? t("all day") : `${clockLabel(s.start, settings.locale)}–${clockLabel(s.end, settings.locale)}`;
    const dates =
      s.startsOn || s.endsOn
        ? ` · ${s.startsOn ? fmt.calendarDate(s.startsOn) : "…"} → ${s.endsOn ? fmt.calendarDate(s.endsOn) : "…"}`
        : "";
    return `${days} · ${hours}${dates}`;
  };

  const what = (s: Special) => {
    if (s.type === "FIXED_PRICE") {
      return s.items
        .map((i) => {
          const item = itemById.get(i.menuItemId);
          return `${item?.name ?? "?"} ${fmt.money(i.price ?? 0)}${item ? ` (${t("was {amount}", { amount: fmt.money(item.price) })})` : ""}`;
        })
        .join(" · ");
    }
    const targets = s.allItems
      ? [t("the whole menu")]
      : [...s.categoryIds.map((id) => catById.get(id)?.name ?? "?"), ...s.items.map((i) => itemById.get(i.menuItemId)?.name ?? "?")];
    return t("{pct}% off {targets}", { pct: s.percentOff, targets: targets.join(", ") });
  };

  async function toggle(s: Special) {
    const res = await api(`/api/price-rules/${s.id}`, { method: "PATCH", body: { active: !s.active } });
    if (!res.ok) return toast.error(res.error);
    toast.success(s.active ? t("{name} switched off", { name: s.name }) : t("{name} switched on", { name: s.name }));
    router.refresh();
  }

  return (
    <div className="max-w-4xl">
      <ButtonLink href="/menu" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Menu")}
      </ButtonLink>
      <PageHeader
        title={t("Specials")}
        description={t("Prices that switch on by themselves at set times, like happy hour or a lunch deal. Times use the restaurant's time zone ({zone}).", {
          zone: settings.timezone,
        })}
        actions={
          canEdit ? (
            <Button icon={Plus} onClick={() => setEditing("new")} disabled={!itemById.size}>
              {t("New special")}
            </Button>
          ) : null
        }
      />

      {specials.length === 0 ? (
        <EmptyState
          icon={Clock}
          title={t("No specials yet")}
          description={t("e.g. Happy hour: 20% off drinks, Sun–Thu 4–7 PM. The till switches prices on and off by itself.")}
          action={canEdit && itemById.size ? <Button onClick={() => setEditing("new")}>{t("New special")}</Button> : null}
        />
      ) : (
        <div className="space-y-3">
          {specials.map((s) => {
            const st = status(s);
            return (
              <Card key={s.id} className={cn(!s.active && "opacity-70")}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold tracking-tight">{s.name}</h2>
                      {s.branchName ? <Badge tone="info">{s.branchName}</Badge> : null}
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                    <p className="mt-1 text-[13px] text-ink-2">{when(s)}</p>
                    <p className="mt-0.5 text-[13px] text-muted">{what(s)}</p>
                  </div>
                  {canEdit ? (
                    <div className="flex shrink-0 gap-1">
                      <Button size="sm" variant="secondary" onClick={() => toggle(s)}>
                        {s.active ? t("Switch off") : t("Switch on")}
                      </Button>
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(s)} aria-label={t("Edit {name}", { name: s.name })} />
                      <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDeleting(s)} aria-label={t("Delete {name}", { name: s.name })} />
                    </div>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <p className="mt-4 text-[12.5px] text-muted">
        {t("Items sent to the kitchen keep the price they were sent at. If two specials cover the same item, the lower price wins. Options and set meal upgrades keep their own prices.")}
      </p>

      {editing ? (
        <SpecialEditor
          special={editing === "new" ? null : editing}
          categories={categories}
          dayNames={dayNames}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={deleting ? t("Delete {name}?", { name: deleting.name }) : ""}
        description={t("Past sales keep the price they were sold at.")}
        confirmLabel={t("Delete")}
        danger
        onConfirm={async () => {
          if (!deleting) return;
          const res = await api(`/api/price-rules/${deleting.id}`, { method: "DELETE" });
          if (!res.ok) return toast.error(res.error);
          toast.success(t("Special deleted"));
          setDeleting(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function SpecialEditor({
  special,
  categories,
  dayNames,
  onClose,
  onSaved,
}: {
  special: Special | null;
  categories: MenuCategory[];
  dayNames: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const { fmt, branches } = useApp();
  const allItems = useMemo(() => categories.flatMap((c) => c.items), [categories]);
  const itemById = useMemo(() => new Map(allItems.map((i) => [i.id, i])), [allItems]);
  const [form, setForm] = useState({
    branchId: special?.branchId ?? "",
    name: special?.name ?? "",
    active: special?.active ?? true,
    days: special?.days ?? [0, 1, 2, 3, 4, 5, 6],
    start: special?.start ?? "16:00",
    end: special?.end ?? "19:00",
    startsOn: special?.startsOn ?? "",
    endsOn: special?.endsOn ?? "",
    type: special?.type ?? ("PERCENT" as "PERCENT" | "FIXED_PRICE"),
    percentOff: special?.percentOff ? String(special.percentOff) : "",
    allItems: special?.allItems ?? false,
    categoryIds: special?.categoryIds ?? [],
  });
  // PERCENT: items covered. FIXED_PRICE: items with their special price.
  const [items, setItems] = useState<{ menuItemId: string; price: string }[]>(
    () => special?.items.map((i) => ({ menuItemId: i.menuItemId, price: i.price == null ? "" : String(i.price) })) ?? [],
  );
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState(false);
  const percent = form.type === "PERCENT";
  const pct = Number(form.percentOff) || 0;

  const invalid =
    !form.name.trim() ||
    !form.days.length ||
    !form.start ||
    !form.end ||
    (!!form.startsOn && !!form.endsOn && form.endsOn < form.startsOn) ||
    (percent
      ? !(pct > 0 && pct <= 100) || (!form.allItems && !form.categoryIds.length && !items.length)
      : !items.length || items.some((i) => i.price === "" || !(Number(i.price) >= 0)));

  function addItem(id: string) {
    if (!id || items.some((i) => i.menuItemId === id)) return;
    setItems([...items, { menuItemId: id, price: "" }]);
    setAdding("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (invalid) return;
    setBusy(true);
    const body = {
      name: form.name.trim(),
      active: form.active,
      days: form.days,
      start: form.start,
      end: form.end,
      startsOn: form.startsOn || null,
      endsOn: form.endsOn || null,
      type: form.type,
      percentOff: percent ? pct : null,
      allItems: percent && form.allItems,
      branchId: form.branchId || null,
      categoryIds: percent && !form.allItems ? form.categoryIds : [],
      items: percent && form.allItems ? [] : items.map((i) => ({ menuItemId: i.menuItemId, price: percent ? null : Number(i.price) })),
    };
    const res = special ? await api(`/api/price-rules/${special.id}`, { method: "PATCH", body }) : await api("/api/price-rules", { body });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(special ? t("Special updated") : t("Special added"));
    onSaved();
  }

  const toggleDay = (d: number) =>
    setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() }));
  const toggleCat = (id: string) =>
    setForm((f) => ({ ...f, categoryIds: f.categoryIds.includes(id) ? f.categoryIds.filter((x) => x !== id) : [...f.categoryIds, id] }));
  const chip = (on: boolean) =>
    cn("rounded-full border px-3 py-1.5 text-[13px] font-medium transition", on ? "border-ink bg-ink text-on-ink" : "border-line text-ink-2 hover:border-line-strong");
  const overnight = form.start && form.end && form.end < form.start;

  return (
    <Modal open onClose={onClose} title={special ? t("Edit {name}", { name: special.name }) : t("New special")} size="lg">
      <form onSubmit={save} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Name")}>
            <Input value={form.name} maxLength={60} required placeholder={t("e.g. Happy hour")} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          {branches.length > 1 ? (
            <Field label={t("Runs in")} className="sm:col-span-2">
              <Select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
                <option value="">{t("All branches")}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label={t("Type")}>
            <div className="grid grid-cols-2 rounded-lg bg-sunken p-0.5">
              {(
                [
                  { id: "PERCENT", label: "Percent off" },
                  { id: "FIXED_PRICE", label: "Special prices" },
                ] as const
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setForm({ ...form, type: o.id })}
                  className={cn("rounded-md py-1.5 text-[13px] font-medium", form.type === o.id ? "bg-surface text-ink shadow-sm" : "text-muted")}
                >
                  {t(o.label)}
                </button>
              ))}
            </div>
          </Field>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-[13px] font-medium text-ink-2">{t("Days")}</p>
            <button type="button" className="text-[12.5px] text-ember-600 hover:underline" onClick={() => setForm({ ...form, days: [0, 1, 2, 3, 4, 5, 6] })}>
              {t("Every day")}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {dayNames.map((name, d) => (
              <button key={d} type="button" aria-pressed={form.days.includes(d)} onClick={() => toggleDay(d)} className={chip(form.days.includes(d))}>
                {name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Field label={t("From")}>
            <Input type="time" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
          </Field>
          <Field label={t("Until")}>
            <Input type="time" required value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
          </Field>
          <Field label={t("Starting on")} hint={t("Optional")}>
            <Input type="date" value={form.startsOn} onChange={(e) => setForm({ ...form, startsOn: e.target.value })} />
          </Field>
          <Field label={t("Ending on")} hint={t("Optional")}>
            <Input type="date" value={form.endsOn} min={form.startsOn || undefined} onChange={(e) => setForm({ ...form, endsOn: e.target.value })} />
          </Field>
        </div>
        <p className="-mt-3 text-[12.5px] text-muted">
          {form.start === form.end
            ? t("Same start and end time: runs all day.")
            : overnight
              ? t("Runs past midnight, into the next morning.")
              : t("Set the same start and end time to run all day.")}
        </p>

        {percent ? (
          <div className="space-y-3">
            <Field label={t("Percent off")} className="max-w-[160px]">
              <Input type="number" min="1" max="100" step="0.5" required value={form.percentOff} onChange={(e) => setForm({ ...form, percentOff: e.target.value })} className="num" />
            </Field>
            <label className="flex items-center gap-2 text-[13.5px]">
              <input type="checkbox" checked={form.allItems} onChange={(e) => setForm({ ...form, allItems: e.target.checked })} />
              {t("Whole menu")}
            </label>
            {form.allItems ? null : (
              <>
                <div>
                  <p className="mb-1.5 text-[13px] font-medium text-ink-2">{t("Categories")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {categories.map((c) => (
                      <button key={c.id} type="button" aria-pressed={form.categoryIds.includes(c.id)} onClick={() => toggleCat(c.id)} className={chip(form.categoryIds.includes(c.id))}>
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
                <ItemPicker categories={categories} value={adding} onPick={addItem} label={t("Single items")} exclude={items.map((i) => i.menuItemId)} />
                {items.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {items.map((i) => (
                      <span key={i.menuItemId} className="inline-flex items-center gap-1 rounded-full bg-sunken px-2.5 py-1 text-[13px]">
                        {itemById.get(i.menuItemId)?.name ?? "?"}
                        <button type="button" onClick={() => setItems(items.filter((x) => x.menuItemId !== i.menuItemId))} aria-label={t("Remove")} className="text-faint hover:text-bad">
                          <X className="size-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <ItemPicker categories={categories} value={adding} onPick={addItem} label={t("Add an item")} exclude={items.map((i) => i.menuItemId)} />
            {items.map((i) => {
              const item = itemById.get(i.menuItemId);
              return (
                <div key={i.menuItemId} className="grid grid-cols-[1fr_130px_32px] items-center gap-2 rounded-lg border border-line px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium">{item?.name ?? "?"}</p>
                    {item ? <p className="num text-[12px] text-muted">{t("Regular {amount}", { amount: fmt.money(item.price) })}</p> : null}
                  </div>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={i.price}
                    placeholder={t("Special price")}
                    aria-label={t("Special price")}
                    onChange={(e) => setItems(items.map((x) => (x.menuItemId === i.menuItemId ? { ...x, price: e.target.value } : x)))}
                    className="num"
                  />
                  <button type="button" onClick={() => setItems(items.filter((x) => x.menuItemId !== i.menuItemId))} className="grid place-items-center text-faint hover:text-bad" aria-label={t("Remove")}>
                    <X className="size-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <label className="flex items-center gap-2 text-[13.5px]">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          {t("Switched on")}
        </label>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy || invalid}>
            {busy ? t("Saving…") : t("Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ItemPicker({
  categories,
  value,
  onPick,
  label,
  exclude,
}: {
  categories: MenuCategory[];
  value: string;
  onPick: (id: string) => void;
  label: string;
  exclude: string[];
}) {
  const t = useT();
  const { fmt } = useApp();
  return (
    <Field label={label}>
      <Select value={value} onChange={(e) => onPick(e.target.value)}>
        <option value="">{t("Pick an item…")}</option>
        {categories.map((c) => (
          <optgroup key={c.id} label={c.name}>
            {c.items.map((i) => (
              <option key={i.id} value={i.id} disabled={exclude.includes(i.id)}>
                {i.name} · {fmt.money(i.price)}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
    </Field>
  );
}
