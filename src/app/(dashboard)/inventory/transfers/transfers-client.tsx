"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, PackageCheck, Plus, Trash2, Truck, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { ConfirmDialog, Modal } from "@/components/modal";
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  TableWrap,
  TextArea,
  type Tone,
  tbodyRow,
  td,
  th,
  theadRow,
} from "@/components/ui";
import { api } from "@/lib/client-api";
import type { TransferView } from "@/lib/transfers";

type BranchRef = { id: string; name: string; code: string };
type StockItem = { id: string; name: string; unit: string; quantity: number; unitCost: number };

const STATUS_TONE: Record<TransferView["status"], Tone> = { SENT: "warn", RECEIVED: "good", CANCELLED: "neutral" };

export function TransfersClient({
  branch,
  transfers,
  destinations,
  items,
  canEdit,
}: {
  branch: BranchRef;
  transfers: TransferView[];
  destinations: BranchRef[];
  items: StockItem[];
  canEdit: boolean;
}) {
  const t = useT();
  const { fmt } = useApp();
  const router = useRouter();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [receiving, setReceiving] = useState<TransferView | null>(null);
  const [cancelling, setCancelling] = useState<TransferView | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const incoming = transfers.filter((x) => x.status === "SENT" && x.direction === "in");
  const statusLabel = (s: TransferView["status"]) => (s === "SENT" ? t("In transit") : s === "RECEIVED" ? t("Received") : t("Cancelled"));

  return (
    <div>
      <ButtonLink href="/inventory" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Inventory")}
      </ButtonLink>
      <PageHeader
        title={t("Stock transfers")}
        description={t("Send stock from {branch} to another branch. It leaves here at once and arrives there when they count it in.", {
          branch: branch.name,
        })}
        actions={
          canEdit && destinations.length > 0 ? (
            <Button icon={Plus} onClick={() => setSending(true)}>
              {t("Send stock")}
            </Button>
          ) : null
        }
      />

      {incoming.length > 0 ? (
        <div className="mb-4 rounded-xl border border-warn/30 bg-warn-bg px-4 py-3 text-[13.5px] text-warn">
          {t("{count} transfer(s) on the way to {branch}. Count them in when they arrive.", { count: incoming.length, branch: branch.name })}
        </div>
      ) : null}

      {destinations.length === 0 && transfers.length === 0 ? (
        <EmptyState icon={Truck} title={t("Only one branch")} description={t("Transfers move stock between branches. Open a second branch to use them.")} />
      ) : transfers.length === 0 ? (
        <EmptyState icon={Truck} title={t("No transfers yet")} description={t("Stock sent to or from this branch shows here.")} />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Transfer")}</th>
              <th className={th}>{t("Branch")}</th>
              <th className={th}>{t("Items")}</th>
              <th className={`${th} text-right`}>{t("Value")}</th>
              <th className={th}>{t("Status")}</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {transfers.map((x) => {
              const other = x.direction === "in" ? x.from : x.to;
              const expanded = open === x.id;
              return (
                <tr key={x.id} className={tbodyRow}>
                  <td className={`${td} align-top`}>
                    <button type="button" className="text-left" onClick={() => setOpen(expanded ? null : x.id)}>
                      <p className="flex items-center gap-1.5 font-medium hover:underline">
                        {x.direction === "in" ? (
                          <ArrowDownLeft className="size-4 text-good" aria-hidden />
                        ) : (
                          <ArrowUpRight className="size-4 text-warn" aria-hidden />
                        )}
                        #{x.number}
                      </p>
                      <p className="text-[12px] text-muted">
                        {fmt.dateTime(x.sentAt)} · {x.sentBy}
                      </p>
                    </button>
                  </td>
                  <td className={`${td} align-top`}>
                    <p className="text-[12px] text-muted">{x.direction === "in" ? t("From") : t("To")}</p>
                    <p>{other.name}</p>
                  </td>
                  <td className={`${td} align-top text-[13px]`}>
                    {expanded ? (
                      <ul className="space-y-0.5">
                        {x.lines.map((l) => (
                          <li key={l.id}>
                            {l.name}: <span className="num">{fmt.number(l.quantity, 3)}</span> {l.unit}
                            {l.receivedQuantity != null && l.receivedQuantity < l.quantity ? (
                              <span className="text-bad">
                                {" "}
                                ({t("received {n}", { n: fmt.number(l.receivedQuantity, 3) })})
                              </span>
                            ) : null}
                          </li>
                        ))}
                        {x.note ? <li className="pt-1 text-muted">{x.note}</li> : null}
                      </ul>
                    ) : (
                      <button type="button" className="text-left text-ink-2 hover:underline" onClick={() => setOpen(x.id)}>
                        {x.lines
                          .slice(0, 3)
                          .map((l) => l.name)
                          .join(", ")}
                        {x.lines.length > 3 ? ` +${x.lines.length - 3}` : ""}
                      </button>
                    )}
                  </td>
                  <td className={`${td} num text-right align-top`}>{fmt.money(x.value)}</td>
                  <td className={`${td} align-top`}>
                    <Badge tone={STATUS_TONE[x.status]}>{statusLabel(x.status)}</Badge>
                    {x.receivedAt ? (
                      <p className="mt-1 text-[12px] text-muted">
                        {fmt.dateTime(x.receivedAt)}
                        {x.receivedBy ? ` · ${x.receivedBy}` : ""}
                      </p>
                    ) : null}
                  </td>
                  <td className={`${td} text-right align-top whitespace-nowrap`}>
                    {canEdit && x.status === "SENT" && x.direction === "in" ? (
                      <Button size="sm" icon={PackageCheck} onClick={() => setReceiving(x)}>
                        {t("Receive")}
                      </Button>
                    ) : null}
                    {canEdit && x.status === "SENT" && x.direction === "out" ? (
                      <Button size="sm" variant="ghost" icon={X} onClick={() => setCancelling(x)}>
                        {t("Cancel")}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}

      {sending ? (
        <SendModal
          branch={branch}
          destinations={destinations}
          items={items}
          onClose={() => setSending(false)}
          onSent={() => {
            setSending(false);
            router.refresh();
          }}
        />
      ) : null}
      {receiving ? (
        <ReceiveModal
          transfer={receiving}
          onClose={() => setReceiving(null)}
          onDone={() => {
            setReceiving(null);
            router.refresh();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        title={t("Cancel transfer #{n}?", { n: cancelling?.number ?? "" })}
        description={t("The stock goes back into {branch}.", { branch: branch.name })}
        confirmLabel={t("Cancel transfer")}
        danger
        onConfirm={async () => {
          if (!cancelling) return;
          const res = await api(`/api/transfers/${cancelling.id}`, { method: "PATCH", body: { action: "cancel" } });
          if (!res.ok) return toast.error(res.error);
          toast.success(t("Transfer #{n} cancelled", { n: cancelling.number }));
          setCancelling(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function SendModal({
  branch,
  destinations,
  items,
  onClose,
  onSent,
}: {
  branch: BranchRef;
  destinations: BranchRef[];
  items: StockItem[];
  onClose: () => void;
  onSent: () => void;
}) {
  const t = useT();
  const { fmt } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [to, setTo] = useState(destinations[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<{ itemId: string; quantity: string }[]>([{ itemId: "", quantity: "" }]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const picked = new Set(lines.map((l) => l.itemId));
  const value = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (byId.get(l.itemId)?.unitCost ?? 0), 0);

  const setLine = (i: number, patch: Partial<{ itemId: string; quantity: string }>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const filled = lines.filter((l) => l.itemId && Number(l.quantity) > 0);
    if (filled.length === 0) return toast.error(t("Add at least one item"));
    setBusy(true);
    const res = await api<{ number: number }>("/api/transfers", {
      body: { toBranchId: to, note, lines: filled.map((l) => ({ inventoryItemId: l.itemId, quantity: Number(l.quantity) })) },
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Transfer #{n} sent", { n: res.data.number }));
    onSent();
  }

  return (
    <Modal open onClose={onClose} title={t("Send stock")} description={t("From {branch}", { branch: branch.name })} size="lg">
      <form onSubmit={send} className="space-y-3">
        <Field label={t("To branch")}>
          <Select value={to} onChange={(e) => setTo(e.target.value)} required>
            {destinations.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="space-y-2">
          {lines.map((l, i) => {
            const item = byId.get(l.itemId);
            const over = item && Number(l.quantity) > item.quantity;
            return (
              <div key={i} className="grid grid-cols-[1fr_8rem_auto] items-start gap-2">
                <div>
                  <Select value={l.itemId} onChange={(e) => setLine(i, { itemId: e.target.value })} aria-label={t("Item")}>
                    <option value="">{t("Pick an item")}</option>
                    {items.map((it) => (
                      <option key={it.id} value={it.id} disabled={it.id !== l.itemId && picked.has(it.id)}>
                        {it.name} ({fmt.number(it.quantity, 3)} {it.unit})
                      </option>
                    ))}
                  </Select>
                  {over ? <p className="mt-1 text-xs text-bad">{t("More than this branch has in stock")}</p> : null}
                </div>
                <div className="relative">
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={l.quantity}
                    onChange={(e) => setLine(i, { quantity: e.target.value })}
                    placeholder={t("Qty")}
                    aria-label={t("Quantity")}
                    className="pr-10"
                  />
                  {item ? <span className="pointer-events-none absolute right-3 top-2 text-[12px] text-muted">{item.unit}</span> : null}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  icon={Trash2}
                  aria-label={t("Remove")}
                  disabled={lines.length === 1}
                  onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                />
              </div>
            );
          })}
          <Button type="button" size="sm" variant="ghost" icon={Plus} onClick={() => setLines((ls) => [...ls, { itemId: "", quantity: "" }])}>
            {t("Add item")}
          </Button>
        </div>
        <Field label={t("Note")}>
          <TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t("e.g. Sent with the 3 pm van")} />
        </Field>
        <div className="flex items-center justify-between border-t border-line pt-3">
          <p className="text-[13px] text-muted">
            {t("Value at cost")}: <span className="num font-medium text-ink">{fmt.money(value)}</span>
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Close")}
            </Button>
            <Button type="submit" icon={Truck} disabled={busy || !to}>
              {busy ? t("Sending…") : t("Send")}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function ReceiveModal({ transfer, onClose, onDone }: { transfer: TransferView; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { fmt } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(transfer.lines.map((l) => [l.id, String(l.quantity)])),
  );
  const short = transfer.lines.filter((l) => (Number(counts[l.id]) || 0) < l.quantity);

  async function receive(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api(`/api/transfers/${transfer.id}`, {
      method: "PATCH",
      body: {
        action: "receive",
        note,
        lines: transfer.lines.map((l) => ({ lineId: l.id, receivedQuantity: Number(counts[l.id]) || 0 })),
      },
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Transfer #{n} received", { n: transfer.number }));
    onDone();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t("Receive transfer #{n}", { n: transfer.number })}
      description={t("From {branch}. Enter what actually arrived; anything missing is recorded as waste here.", { branch: transfer.from.name })}
      size="lg"
    >
      <form onSubmit={receive} className="space-y-3">
        <div className="divide-y divide-line rounded-lg border border-line">
          {transfer.lines.map((l) => (
            <div key={l.id} className="grid grid-cols-[1fr_9rem] items-center gap-3 px-3 py-2">
              <div>
                <p className="font-medium">{l.name}</p>
                <p className="text-[12px] text-muted">
                  {t("Sent")}: <span className="num">{fmt.number(l.quantity, 3)}</span> {l.unit}
                </p>
              </div>
              <div className="relative">
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max={l.quantity}
                  step="any"
                  required
                  value={counts[l.id]}
                  onChange={(e) => setCounts((c) => ({ ...c, [l.id]: e.target.value }))}
                  aria-label={t("Received {name}", { name: l.name })}
                  className="pr-10"
                />
                <span className="pointer-events-none absolute right-3 top-2 text-[12px] text-muted">{l.unit}</span>
              </div>
            </div>
          ))}
        </div>
        {short.length > 0 ? (
          <p className="text-[13px] text-bad">
            {t("Short: {items}. The missing amount goes to waste.", { items: short.map((l) => l.name).join(", ") })}
          </p>
        ) : null}
        <Field label={t("Note")}>
          <TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </Field>
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("Close")}
          </Button>
          <Button type="submit" icon={PackageCheck} disabled={busy}>
            {busy ? t("Saving…") : t("Receive into stock")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
