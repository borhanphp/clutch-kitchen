"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, ChefHat, Clock, Flame, RefreshCw } from "lucide-react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn, enumLabel } from "@/lib/format";
import type { KitchenTicket } from "@/lib/kitchen";

type Status = KitchenTicket["kitchenStatus"];

const COLUMNS: { id: Exclude<Status, "SERVED">; label: string; next: Status; nextLabel: string; prev?: Status }[] = [
  { id: "NEW", label: "New", next: "PREPARING", nextLabel: "Start" },
  { id: "PREPARING", label: "Preparing", next: "READY", nextLabel: "Ready", prev: "NEW" },
  { id: "READY", label: "Ready to serve", next: "SERVED", nextLabel: "Served", prev: "PREPARING" },
];

const POLL_MS = 5000;

export function KitchenBoard({ initial }: { initial: KitchenTicket[] }) {
  const toast = useToast();
  const [tickets, setTickets] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [stale, setStale] = useState(false);

  const load = useCallback(async () => {
    const res = await api<KitchenTicket[]>("/api/kitchen");
    if (res.ok) {
      setTickets(res.data);
      setStale(false);
    } else {
      setStale(true);
    }
  }, []);

  useEffect(() => {
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [load]);

  async function move(ticket: KitchenTicket, status: Status) {
    setTickets((prev) =>
      status === "SERVED"
        ? prev.filter((t) => t.id !== ticket.id)
        : prev.map((t) => (t.id === ticket.id ? { ...t, kitchenStatus: status } : t)),
    );
    const res = await api(`/api/orders/${ticket.id}/kitchen`, { method: "PATCH", body: { status } });
    if (!res.ok) {
      toast.error(res.error);
      load();
    }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Kitchen display</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
            <span className={cn("size-2 rounded-full", stale ? "bg-bad" : "animate-pulse bg-good")} />
            {stale ? "Connection lost. Retrying…" : `Live · refreshes every ${POLL_MS / 1000}s`}
          </p>
        </div>
        <Button variant="secondary" icon={RefreshCw} onClick={load}>
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = tickets.filter((t) => t.kitchenStatus === col.id);
          return (
            <section key={col.id} className="flex min-h-[60vh] flex-col rounded-card bg-sunken/70 p-3">
              <header className="mb-3 flex items-center justify-between px-1">
                <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-2">{col.label}</h2>
                <span className="num rounded-full bg-surface px-2 text-[12px] font-semibold">{list.length}</span>
              </header>
              <div className="space-y-3">
                {list.length === 0 ? (
                  <p className="flex flex-col items-center gap-2 py-10 text-[13px] text-faint">
                    <ChefHat className="size-5" aria-hidden />
                    Nothing here
                  </p>
                ) : (
                  list.map((t) => {
                    const mins = Math.max(Math.floor((now - new Date(t.createdAt).getTime()) / 60000), 0);
                    const late = mins >= 20;
                    const slow = mins >= 10;
                    return (
                      <article
                        key={t.id}
                        className={cn(
                          "rounded-xl border-l-4 bg-surface p-3.5 shadow-card",
                          late ? "border-l-bad" : slow ? "border-l-warn" : "border-l-good",
                        )}
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="num text-[18px] font-semibold">#{t.orderNumber}</p>
                            <p className="text-[12.5px] text-muted">
                              {enumLabel(t.orderType)}
                              {t.tableNumber ? ` · Table ${t.tableNumber}` : ""}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "num inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium",
                              late ? "bg-bad-bg text-bad" : slow ? "bg-warn-bg text-warn" : "bg-sunken text-ink-2",
                            )}
                          >
                            {late ? <Flame className="size-3" aria-hidden /> : <Clock className="size-3" aria-hidden />}
                            {mins}m
                          </span>
                        </div>
                        <ul className="mt-3 space-y-1.5 border-t border-line pt-2.5">
                          {t.items.map((i) => (
                            <li key={i.id} className="text-[14px]">
                              <span className="num mr-1.5 font-semibold">{i.quantity}×</span>
                              {i.name}
                              {i.note ? (
                                <span className="block pl-6 text-[12.5px] font-medium text-ember-700">↳ {i.note}</span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                        {t.note ? (
                          <p className="mt-2 rounded-md bg-ember-50 px-2 py-1 text-[12.5px] text-ember-700">{t.note}</p>
                        ) : null}
                        <div className="mt-3 flex gap-1.5">
                          {col.prev ? (
                            <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => move(t, col.prev!)} aria-label="Move back" />
                          ) : null}
                          <Button
                            size="sm"
                            variant={col.id === "READY" ? "accent" : "primary"}
                            className="flex-1"
                            icon={col.id === "READY" ? Check : undefined}
                            onClick={() => move(t, col.next)}
                          >
                            {col.nextLabel}
                          </Button>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
