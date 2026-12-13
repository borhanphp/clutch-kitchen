"use client";

import { useEffect, useRef, useState } from "react";
import { Search, UserPlus, UserRound, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { Modal } from "@/components/modal";
import { Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/client-api";
import type { CustomerSummary } from "@/lib/customers";
import { phoneProblem } from "@/lib/phone";

export type PickedCustomer = { id: string; name: string | null; phone: string; visits?: number; points?: number };

/** Shows the guest on the ticket, with a search / quick-add dialog to pick one. */
export function CustomerPicker({
  customer,
  onChange,
  locked,
  showPoints,
}: {
  customer: PickedCustomer | null;
  showPoints?: boolean;
  onChange: (c: PickedCustomer | null) => void;
  /** The tab already has a guest; it cannot be swapped from the till. */
  locked?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);

  if (customer) {
    return (
      <div className="mt-2 flex items-center gap-2 rounded-lg border border-line bg-sunken/50 px-2.5 py-1.5 text-[13px]">
        <UserRound className="size-4 shrink-0 text-faint" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{customer.name ?? customer.phone}</span>
          {customer.name ? <span className="text-muted"> · {customer.phone}</span> : null}
          {customer.visits ? <span className="text-muted"> · {t(customer.visits === 1 ? "{n} visit" : "{n} visits", { n: customer.visits })}</span> : null}
          {showPoints && customer.points ? <span className="text-ember-600"> · {t(customer.points === 1 ? "{n} point" : "{n} points", { n: customer.points })}</span> : null}
        </span>
        {!locked ? (
          <button type="button" onClick={() => onChange(null)} className="text-faint hover:text-ink" aria-label={t("Remove customer")}>
            <X className="size-4" />
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 flex w-full items-center gap-2 rounded-lg border border-dashed border-line-strong px-2.5 py-1.5 text-[13px] text-muted hover:border-ink hover:text-ink"
      >
        <UserPlus className="size-4" aria-hidden />
        {t("Add customer")}
      </button>
      {open ? (
        <CustomerDialog
          onClose={() => setOpen(false)}
          onPick={(c) => {
            onChange(c);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function CustomerDialog({ onClose, onPick }: { onClose: () => void; onPick: (c: PickedCustomer) => void }) {
  const t = useT();
  const toast = useToast();
  const { fmt } = useApp();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<CustomerSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef("");

  useEffect(() => {
    const term = q.trim();
    latest.current = term;
    if (term.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const res = await api<CustomerSummary[]>(`/api/customers?q=${encodeURIComponent(term)}`);
      // Ignore answers to a search the cashier has already typed past.
      if (latest.current !== term) return;
      setSearching(false);
      if (res.ok) setResults(res.data);
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  function startAdding() {
    // Carry over what was typed: digits are a phone, anything else a name.
    const typed = q.trim();
    if (/^[\d\s+()-]+$/.test(typed)) setPhone(typed);
    else setName(typed);
    setAdding(true);
  }

  const phoneError = phone.trim() ? phoneProblem(phone) : null;
  const canAdd = !!phone.trim() && !phoneError;

  async function add() {
    if (!canAdd) return;
    setBusy(true);
    const res = await api<{ id: string; name: string | null; phone: string; points: number; existing: boolean }>("/api/customers", { body: { name, phone } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    if (res.data.existing) toast.success(t("Already a customer: {name}", { name: res.data.name ?? res.data.phone }));
    onPick({ id: res.data.id, name: res.data.name, phone: res.data.phone, points: res.data.points });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={adding ? t("New customer") : t("Find customer")}
      size="sm"
      footer={
        adding ? (
          <>
            <Button variant="secondary" onClick={() => setAdding(false)} disabled={busy}>
              {t("Back")}
            </Button>
            <Button onClick={add} disabled={busy || !canAdd}>
              {t("Add and pick")}
            </Button>
          </>
        ) : undefined
      }
    >
      {adding ? (
        <div className="space-y-4">
          <Field label={t("Phone")} htmlFor="cust-phone" error={phoneError ? t(phoneError) : null}>
            <Input id="cust-phone" type="tel" value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" />
          </Field>
          <Field label={t("Name (optional)")} htmlFor="cust-name">
            <Input id="cust-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          </Field>
        </div>
      ) : (
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Phone or name")}
              aria-label={t("Phone or name")}
              className="pl-9"
            />
          </div>
          <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onPick({ id: c.id, name: c.name, phone: c.phone, visits: c.visits, points: c.points })}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-sunken"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{c.name ?? c.phone}</span>
                    <span className="block text-[12px] text-muted">
                      {c.name ? `${c.phone} · ` : ""}
                      {c.visits ? t(c.visits === 1 ? "{n} visit · {amount} spent" : "{n} visits · {amount} spent", { n: c.visits, amount: fmt.money(c.spent) }) : t("No visits yet")}
                    </span>
                  </span>
                  {c.lastVisit ? <span className="shrink-0 text-[12px] text-faint">{fmt.date(c.lastVisit)}</span> : null}
                </button>
              </li>
            ))}
          </ul>
          {q.trim().length >= 2 && !searching && results.length === 0 ? (
            <p className="py-3 text-center text-sm text-muted">{t("No customer found.")}</p>
          ) : null}
          <Button variant="secondary" icon={UserPlus} className="mt-3 w-full" onClick={startAdding}>
            {t("New customer")}
          </Button>
        </div>
      )}
    </Modal>
  );
}
