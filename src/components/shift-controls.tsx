"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownToLine, ArrowUpFromLine, Lock, Printer, Wallet } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { Modal } from "@/components/modal";
import { Button, buttonClass, Field, Input } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";

const parse = (v: string) => (v.trim() === "" ? NaN : Number(v));

/** Opening float for a new cash drawer shift. */
export function OpenShiftModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [cash, setCash] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const amount = parse(cash);
  const valid = Number.isFinite(amount) && amount >= 0;

  async function submit() {
    if (!valid) return;
    setBusy(true);
    const res = await api("/api/shifts", { body: { openingCash: amount, note } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Shift opened"));
    setCash("");
    setNote("");
    onClose();
    router.refresh();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("Open shift")}
      description={t("Count the cash in the drawer before you start.")}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button onClick={submit} disabled={!valid || busy}>
            {t("Open shift")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t("Opening cash")} htmlFor="shift-open-cash">
          <Input
            id="shift-open-cash"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={cash}
            onChange={(e) => setCash(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            className="num"
          />
        </Field>
        <Field label={t("Note (optional)")} htmlFor="shift-open-note">
          <Input id="shift-open-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/** Cash put into or taken out of the drawer that is not a sale, e.g. change float or paying a supplier. */
export function CashMoveModal({ shiftId, open, onClose }: { shiftId: string; open: boolean; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [type, setType] = useState<"PAY_OUT" | "PAY_IN">("PAY_OUT");
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const amount = parse(amountText);
  const valid = Number.isFinite(amount) && amount > 0 && reason.trim().length > 0;

  async function submit() {
    if (!valid) return;
    setBusy(true);
    const res = await api(`/api/shifts/${shiftId}/cash`, { body: { type, amount, reason } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(type === "PAY_IN" ? t("Cash paid in") : t("Cash paid out"));
    setAmountText("");
    setReason("");
    onClose();
    router.refresh();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("Pay in / pay out")}
      description={t("Cash added to or taken from the drawer that is not a sale.")}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button onClick={submit} disabled={!valid || busy}>
            {t("Save")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: "PAY_OUT", label: "Pay out", icon: ArrowUpFromLine },
              { id: "PAY_IN", label: "Pay in", icon: ArrowDownToLine },
            ] as const
          ).map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setType(o.id)}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium",
                type === o.id ? "border-ink bg-ink text-on-ink" : "border-line hover:bg-sunken",
              )}
            >
              <o.icon className="size-4" aria-hidden />
              {t(o.label)}
            </button>
          ))}
        </div>
        <Field label={t("Amount")} htmlFor="cash-move-amount">
          <Input
            id="cash-move-amount"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            className="num"
          />
        </Field>
        <Field label={t("Reason")} htmlFor="cash-move-reason">
          <Input
            id="cash-move-reason"
            value={reason}
            maxLength={200}
            placeholder={type === "PAY_OUT" ? t("e.g. Bought ice, paid delivery rider") : t("e.g. Extra change from the safe")}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        </Field>
      </div>
    </Modal>
  );
}

function denominations(currency: string) {
  if (currency === "BDT") return [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
  if (currency === "INR") return [500, 200, 100, 50, 20, 10, 5, 2, 1];
  return [100, 50, 20, 10, 5, 1, 0.25, 0.1, 0.05, 0.01];
}

/**
 * Closes a shift with a blind count: the cashier counts the drawer before seeing what it should
 * hold, so the over/short figure is honest.
 */
export function CloseShiftModal({
  shiftId,
  open,
  onClose,
  cashierName,
}: {
  shiftId: string;
  open: boolean;
  onClose: () => void;
  cashierName?: string;
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { fmt, settings } = useApp();
  const notes = denominations(settings.currency);
  const [mode, setMode] = useState<"total" | "notes">("notes");
  const [total, setTotal] = useState("");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ expected: number; counted: number; difference: number } | null>(null);

  const fromNotes = Math.round(notes.reduce((s, d) => s + d * (Number(counts[d]) || 0), 0) * 100) / 100;
  const counted = mode === "notes" ? fromNotes : parse(total);
  const valid = Number.isFinite(counted) && counted >= 0 && (mode === "total" || Object.values(counts).some((c) => c !== ""));

  function close() {
    if (result) {
      setResult(null);
      setCounts({});
      setTotal("");
      setNote("");
      router.refresh();
    }
    onClose();
  }

  async function submit() {
    if (!valid) return;
    setBusy(true);
    const res = await api<{ expectedCash: string; countedCash: string; difference: number }>(`/api/shifts/${shiftId}/close`, {
      body: { countedCash: counted, note },
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    setResult({ expected: Number(res.data.expectedCash), counted: Number(res.data.countedCash), difference: res.data.difference });
  }

  if (result) {
    const d = result.difference;
    return (
      <Modal
        open={open}
        onClose={close}
        title={t("Shift closed")}
        size="sm"
        footer={
          <>
            <Link href={`/shifts/${shiftId}`} className={buttonClass("secondary")} onClick={close}>
              {t("View shift report")}
            </Link>
            <Button onClick={close}>{t("Done")}</Button>
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted">{t("Expected in drawer")}</span>
            <span className="num">{fmt.money(result.expected)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">{t("Counted")}</span>
            <span className="num">{fmt.money(result.counted)}</span>
          </div>
          <div
            className={cn(
              "mt-3 rounded-lg px-3 py-2.5 text-center font-semibold",
              d === 0 ? "bg-good-bg text-good" : d > 0 ? "bg-warn-bg text-warn" : "bg-bad-bg text-bad",
            )}
          >
            {d === 0
              ? t("Drawer balanced")
              : d > 0
                ? t("Over by {amount}", { amount: fmt.money(d) })
                : t("Short by {amount}", { amount: fmt.money(-d) })}
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={cashierName ? t("Close {name}'s shift", { name: cashierName }) : t("Close shift")}
      description={t("Count the cash in the drawer. You will see if it matches after closing.")}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button onClick={submit} disabled={!valid || busy} icon={Lock}>
            {t("Close shift · {amount}", { amount: fmt.money(Number.isFinite(counted) ? counted : 0) })}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="inline-flex rounded-lg border border-line bg-sunken p-0.5">
          {(
            [
              { id: "notes", label: "Count notes and coins" },
              { id: "total", label: "Enter total" },
            ] as const
          ).map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setMode(o.id)}
              className={cn(
                "rounded-md px-3 py-1.5 text-[13px] font-medium transition",
                mode === o.id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
              )}
            >
              {t(o.label)}
            </button>
          ))}
        </div>

        {mode === "notes" ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-2">
            {notes.map((d) => (
              <label key={d} className="flex items-center gap-2 text-sm">
                <span className="num w-20 shrink-0 text-right text-muted">{fmt.money(d)} ×</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step="1"
                  value={counts[d] ?? ""}
                  onChange={(e) => setCounts({ ...counts, [d]: e.target.value })}
                  className="num h-9"
                  aria-label={fmt.money(d)}
                />
              </label>
            ))}
          </div>
        ) : (
          <Field label={t("Cash counted")} htmlFor="close-shift-total">
            <Input
              id="close-shift-total"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              className="num"
            />
          </Field>
        )}

        <Field label={t("Note (optional)")} htmlFor="close-shift-note">
          <Input
            id="close-shift-note"
            value={note}
            maxLength={300}
            placeholder={t("e.g. Left the float in the safe")}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}

/** The cashier's shift status on the POS: open a shift, move cash, or close it. */
export function ShiftBar({
  shift,
  required,
}: {
  shift: { id: string; openedAt: string; orders: number } | null;
  required: boolean;
}) {
  const t = useT();
  const { fmt } = useApp();
  const [opening, setOpening] = useState(false);
  const [moving, setMoving] = useState(false);
  const [closing, setClosing] = useState(false);

  if (!shift) {
    return (
      <>
        <div
          className={cn(
            "mb-4 flex flex-wrap items-center gap-3 rounded-card border px-4 py-2.5 text-sm",
            required ? "border-warn/30 bg-warn-bg text-warn" : "border-line bg-surface text-muted",
          )}
        >
          <Wallet className="size-4 shrink-0" aria-hidden />
          <span className="flex-1">
            {required ? t("Open a shift to start taking payments.") : t("No cash drawer shift open.")}
          </span>
          <Button size="sm" variant={required ? "primary" : "secondary"} onClick={() => setOpening(true)}>
            {t("Open shift")}
          </Button>
        </div>
        <OpenShiftModal open={opening} onClose={() => setOpening(false)} />
      </>
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface px-4 py-2 text-sm">
        <span className="size-2 rounded-full bg-good" aria-hidden />
        <Link href={`/shifts/${shift.id}`} className="flex-1 text-ink-2 hover:text-ink hover:underline">
          {t("Shift open since {time} · {n} orders", { time: fmt.time(shift.openedAt), n: shift.orders })}
        </Link>
        <Button size="sm" variant="ghost" icon={ArrowUpFromLine} onClick={() => setMoving(true)}>
          {t("Pay in / out")}
        </Button>
        <Button size="sm" variant="secondary" icon={Lock} onClick={() => setClosing(true)}>
          {t("Close shift")}
        </Button>
      </div>
      <CashMoveModal shiftId={shift.id} open={moving} onClose={() => setMoving(false)} />
      <CloseShiftModal shiftId={shift.id} open={closing} onClose={() => setClosing(false)} />
    </>
  );
}

/** Buttons on the shift report: move cash and close (open shifts only), and print. */
export function ShiftReportActions({
  shiftId,
  open,
  cashierName,
}: {
  shiftId: string;
  open: boolean;
  cashierName?: string;
}) {
  const t = useT();
  const [moving, setMoving] = useState(false);
  const [closing, setClosing] = useState(false);
  return (
    <>
      {open ? (
        <>
          <Button variant="secondary" icon={ArrowUpFromLine} onClick={() => setMoving(true)}>
            {t("Pay in / out")}
          </Button>
          <Button icon={Lock} onClick={() => setClosing(true)}>
            {t("Close shift")}
          </Button>
          <CashMoveModal shiftId={shiftId} open={moving} onClose={() => setMoving(false)} />
          <CloseShiftModal shiftId={shiftId} open={closing} onClose={() => setClosing(false)} cashierName={cashierName} />
        </>
      ) : null}
      <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
        {t("Print")}
      </Button>
    </>
  );
}
