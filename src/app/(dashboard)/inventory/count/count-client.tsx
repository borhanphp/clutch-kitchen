"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Search } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Badge, Button, ButtonLink, Input, PageHeader, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import { useT } from "@/components/i18n-provider";

type Item = { id: string; name: string; unit: string; expected: number; unitCost: number; isPrep: boolean };

// A count can take an hour; keep what has been typed if the tablet sleeps or the page reloads.
const DRAFT_KEY = "clutch.stock-count-draft";

export function CountClient({ items }: { items: Item[] }) {
  const router = useRouter();
  const toast = useToast();
  const { fmt } = useApp();
  const t = useT();
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");
  const [q, setQ] = useState("");
  const [showExpected, setShowExpected] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw) as { counts?: Record<string, string>; note?: string };
        const known = new Set(items.map((i) => i.id));
        setCounts(Object.fromEntries(Object.entries(draft.counts ?? {}).filter(([id]) => known.has(id))));
        setNote(draft.note ?? "");
      }
    } catch {
      // A broken draft is not worth an error; start fresh.
    }
    setLoaded(true);
  }, [items]);

  useEffect(() => {
    if (!loaded) return;
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ counts, note }));
  }, [counts, note, loaded]);

  const entered = (id: string) => counts[id] !== undefined && counts[id] !== "" && Number(counts[id]) >= 0;
  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((i) => (!needle || i.name.toLowerCase().includes(needle)) && (!onlyOpen || !entered(i.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, q, onlyOpen, counts]);

  const done = items.filter((i) => entered(i.id));
  const invalid = Object.values(counts).some((v) => v !== "" && !(Number(v) >= 0));
  const variance = done.reduce((s, i) => s + (Number(counts[i.id]) - i.expected) * i.unitCost, 0);

  async function submit() {
    setBusy(true);
    const res = await api<{ id: string; changed: number }>("/api/inventory/counts", {
      body: {
        note: note || undefined,
        lines: done.map((i) => ({ inventoryItemId: i.id, counted: Number(counts[i.id]) })),
      },
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    localStorage.removeItem(DRAFT_KEY);
    toast.success(t(res.data.changed === 1 ? "Count saved. {n} item corrected." : "Count saved. {n} items corrected.", { n: res.data.changed }));
    router.push(`/inventory/counts/${res.data.id}`);
  }

  return (
    <div className="pb-24">
      <ButtonLink href="/inventory" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Inventory")}
      </ButtonLink>
      <PageHeader
        title={t("Count stock")}
        description={t("Count what is on the shelves and type it in. Leave an item blank to skip it. Saving sets stock to what you counted and records the difference.")}
        actions={
          <Button variant="secondary" icon={showExpected ? EyeOff : Eye} onClick={() => setShowExpected((v) => !v)}>
            {showExpected ? t("Hide expected") : t("Show expected")}
          </Button>
        }
      />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search items")} className="pl-9" aria-label={t("Search items")} />
        </div>
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />
          {t("Only items not counted yet")}
        </label>
        {!showExpected ? <p className="text-[12.5px] text-muted sm:ml-auto">{t("Blind count: expected amounts are hidden so they do not sway the count.")}</p> : null}
      </div>

      {items.length === 0 ? (
        <p className="rounded-card border border-dashed border-line-strong py-8 text-center text-sm text-muted">{t("No stock items yet.")}</p>
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Item")}</th>
              {showExpected ? <th className={`${th} text-right`}>{t("Expected")}</th> : null}
              <th className={`${th} w-48`}>{t("Counted")}</th>
              {showExpected ? <th className={`${th} text-right`}>{t("Difference")}</th> : null}
            </tr>
          </thead>
          <tbody>
            {visible.map((i) => {
              const has = entered(i.id);
              const diff = has ? Number(counts[i.id]) - i.expected : 0;
              return (
                <tr key={i.id} className={tbodyRow}>
                  <td className={td}>
                    <p className="flex items-center gap-2 font-medium">
                      {i.name}
                      {i.isPrep ? <Badge tone="accent">{t("Prep")}</Badge> : null}
                    </p>
                  </td>
                  {showExpected ? (
                    <td className={`${td} num text-right text-muted`}>
                      {fmt.number(i.expected, 3)} {i.unit}
                    </td>
                  ) : null}
                  <td className={td}>
                    <div className="relative">
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        inputMode="decimal"
                        value={counts[i.id] ?? ""}
                        onChange={(e) => setCounts((c) => ({ ...c, [i.id]: e.target.value }))}
                        aria-label={t("Counted {name}", { name: i.name })}
                        className={cn("pr-14", has && "border-good")}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-faint">{i.unit}</span>
                    </div>
                  </td>
                  {showExpected ? (
                    <td className={cn(td, "num text-right", !has ? "text-faint" : diff < 0 ? "text-bad" : diff > 0 ? "text-good" : "text-muted")}>
                      {has ? (
                        <>
                          {diff > 0 ? "+" : ""}
                          {fmt.number(diff, 3)} {i.unit}
                          {diff !== 0 ? <span className="block text-[12px]">{fmt.money(diff * i.unitCost)}</span> : null}
                        </>
                      ) : (
                        "–"
                      )}
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {visible.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted">
                  {onlyOpen ? t("Everything has been counted.") : t("No items match “{query}”.", { query: q })}
                </td>
              </tr>
            ) : null}
          </tbody>
        </TableWrap>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 backdrop-blur lg:left-[248px]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
          <p className="text-[13px] text-ink-2">
            <span className="num font-semibold">{t("{done} of {total} counted", { done: done.length, total: items.length })}</span>
            {showExpected && done.length ? (
              <span className={cn("ml-2", variance < 0 ? "text-bad" : "text-muted")}>
                {t("Variance {amount}", { amount: `${variance > 0 ? "+" : ""}${fmt.money(variance)}` })}
              </span>
            ) : null}
          </p>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Note, e.g. Month-end count")} maxLength={200} className="sm:ml-auto sm:w-64" aria-label={t("Note (optional)")} />
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setConfirmClear(true)} disabled={!done.length && !note}>
              {t("Clear")}
            </Button>
            <Button onClick={submit} disabled={busy || !done.length || invalid}>
              {busy ? t("Saving…") : t("Save count")}
            </Button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={() => {
          setCounts({});
          setNote("");
          setConfirmClear(false);
        }}
        title={t("Clear this count?")}
        description={t("Everything typed on this sheet will be removed.")}
        confirmLabel={t("Clear")}
        danger
      />
    </div>
  );
}
