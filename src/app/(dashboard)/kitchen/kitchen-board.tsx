"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, ChefHat, Clock, Flame, RefreshCw } from "lucide-react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn, enumLabel } from "@/lib/format";
import type { KitchenTicket } from "@/lib/kitchen";
import { useT } from "@/components/i18n-provider";

type Status = KitchenTicket["kitchenStatus"];

const COLUMNS: { id: Exclude<Status, "SERVED">; label: string; next: Status; nextLabel: string; prev?: Status }[] = [
  { id: "NEW", label: "New", next: "PREPARING", nextLabel: "Start" },
  { id: "PREPARING", label: "Preparing", next: "READY", nextLabel: "Ready", prev: "NEW" },
  { id: "READY", label: "Ready to serve", next: "SERVED", nextLabel: "Served", prev: "PREPARING" },
];

const POLL_MS = 5000;

export function KitchenBoard({ initial }: { initial: KitchenTicket[] }) {
  const toast = useToast();
  const t = useT();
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
        ? prev.filter((x) => x.id !== ticket.id)
        : prev.map((x) => (x.id === ticket.id ? { ...x, kitchenStatus: status } : x)),
    );
    const res = await api(`/api/orders/${ticket.orderId}/kitchen`, {
      method: "PATCH",
      body: { status, round: ticket.round },
    });
    if (!res.ok) {
      toast.error(res.error);
      load();
    }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{t("Kitchen display")}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
            <span className={cn("size-2 rounded-full", stale ? "bg-bad" : "animate-pulse bg-good")} />
            {stale ? t("Connection lost. Retrying…") : t("Live · refreshes every {n}s", { n: POLL_MS / 1000 })}
          </p>
        </div>
        <Button variant="secondary" icon={RefreshCw} onClick={load}>
          {t("Refresh")}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = tickets.filter((x) => x.kitchenStatus === col.id);
          return (
            <section key={col.id} className="flex min-h-[60vh] flex-col rounded-card bg-sunken/70 p-3">
              <header className="mb-3 flex items-center justify-between px-1">
                <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-2">{t(col.label)}</h2>
                <span className="num rounded-full bg-surface px-2 text-[12px] font-semibold">{list.length}</span>
              </header>
              <div className="space-y-3">
                {list.length === 0 ? (
                  <p className="flex flex-col items-center gap-2 py-10 text-[13px] text-faint">
                    <ChefHat className="size-5" aria-hidden />
                    {t("Nothing here")}
                  </p>
                ) : (
                  list.map((ticket) => {
                    const mins = Math.max(Math.floor((now - new Date(ticket.createdAt).getTime()) / 60000), 0);
                    const late = mins >= 20;
                    const slow = mins >= 10;
                    return (
                      <article
                        key={ticket.id}
                        className={cn(
                          "rounded-xl border-l-4 bg-surface p-3.5 shadow-card",
                          late ? "border-l-bad" : slow ? "border-l-warn" : "border-l-good",
                        )}
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="num flex items-center gap-2 text-[18px] font-semibold">
                              #{ticket.orderNumber}
                              {ticket.round > 1 ? (
                                <span className="rounded-md bg-ember-50 px-1.5 py-0.5 text-[11.5px] font-semibold text-ember-700">
                                  {t("Round {n}", { n: ticket.round })}
                                </span>
                              ) : null}
                            </p>
                            <p className="text-[12.5px] text-muted">
                              {t(enumLabel(ticket.orderType))}
                              {ticket.tableNumber ? ` · ${t("Table {n}", { n: ticket.tableNumber })}` : ""}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "num inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium",
                              late ? "bg-bad-bg text-bad" : slow ? "bg-warn-bg text-warn" : "bg-sunken text-ink-2",
                            )}
                          >
                            {late ? <Flame className="size-3" aria-hidden /> : <Clock className="size-3" aria-hidden />}
                            {t("{n}m", { n: mins })}
                          </span>
                        </div>
                        <ul className="mt-3 space-y-1.5 border-t border-line pt-2.5">
                          {ticket.items.map((i) => (
                            <li key={i.id} className={cn("text-[14px]", (i.voided || i.fullyRefunded) && "text-faint line-through")}>
                              <span className="num mr-1.5 font-semibold">{i.quantity}×</span>
                              {i.name}
                              {i.voided || i.fullyRefunded ? (
                                <span className="ml-2 rounded bg-bad-bg px-1 text-[11px] font-semibold text-bad no-underline">
                                  {i.voided ? t("Cancelled") : t("Refunded")}
                                </span>
                              ) : i.refunded ? (
                                <span className="num ml-2 rounded bg-warn-bg px-1 text-[11px] font-semibold text-warn">
                                  {t("{n} refunded", { n: i.refunded })}
                                </span>
                              ) : null}
                              {i.components.map((c, idx) => (
                                <span key={`c${idx}`} className="block pl-6 text-[13px] text-ink-2">
                                  • {c.quantity > 1 ? `${c.quantity}× ` : ""}
                                  {c.name}
                                </span>
                              ))}
                              {i.modifiers.map((m, idx) => (
                                <span
                                  key={idx}
                                  className={cn("block pl-6 text-[12.5px] font-medium", m.kind === "REMOVE" ? "text-bad" : "text-ink-2")}
                                >
                                  {m.kind === "REMOVE" ? "✕" : "+"} {m.name}
                                </span>
                              ))}
                              {i.note ? (
                                <span className="block pl-6 text-[12.5px] font-medium text-ember-700">↳ {i.note}</span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                        {ticket.note ? (
                          <p className="mt-2 rounded-md bg-ember-50 px-2 py-1 text-[12.5px] text-ember-700">{ticket.note}</p>
                        ) : null}
                        <div className="mt-3 flex gap-1.5">
                          {col.prev ? (
                            <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => move(ticket, col.prev!)} aria-label={t("Move back")} />
                          ) : null}
                          <Button
                            size="sm"
                            variant={col.id === "READY" ? "accent" : "primary"}
                            className="flex-1"
                            icon={col.id === "READY" ? Check : undefined}
                            onClick={() => move(ticket, col.next)}
                          >
                            {t(col.nextLabel)}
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
