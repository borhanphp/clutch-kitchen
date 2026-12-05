"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, Pencil, Trash2 } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Button, Field, Input, Select } from "@/components/ui";
import { api } from "@/lib/client-api";
import { SupplierModal, type EditableSupplier } from "../suppliers-client";

const METHODS = [
  { id: "CASH", label: "Cash" },
  { id: "BANK", label: "Bank transfer" },
  { id: "MOBILE", label: "Mobile banking" },
  { id: "CHEQUE", label: "Cheque" },
  { id: "OTHER", label: "Other" },
] as const;
type Method = (typeof METHODS)[number]["id"];

export function AccountActions({ supplier, owed, hasShift }: { supplier: EditableSupplier; owed: number; hasShift: boolean }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { fmt } = useApp();
  const [paying, setPaying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("CASH");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [fromTill, setFromTill] = useState(false);
  const [busy, setBusy] = useState(false);
  const value = Number(amount);
  const valid = amount.trim() !== "" && value > 0;

  function open() {
    setAmount(owed > 0 ? String(owed) : "");
    setReference("");
    setNote("");
    setFromTill(false);
    setPaying(true);
  }

  async function submit() {
    if (!valid) return;
    setBusy(true);
    const res = await api(`/api/suppliers/${supplier.id}/payments`, {
      body: { amount: value, method, reference, note, fromTill: method === "CASH" && hasShift && fromTill },
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Paid {name} {amount}", { name: supplier.name, amount: fmt.money(value) }));
    setPaying(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
        {t("Edit")}
      </Button>
      <Button icon={Banknote} onClick={open}>
        {t("Record payment")}
      </Button>

      {editing ? (
        <SupplierModal
          supplier={supplier}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            router.refresh();
          }}
        />
      ) : null}

      <Modal
        open={paying}
        onClose={() => setPaying(false)}
        title={t("Pay {name}", { name: supplier.name })}
        description={owed > 0 ? t("You owe {amount}. Payments clear the oldest bills first.", { amount: fmt.money(owed) }) : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPaying(false)} disabled={busy}>
              {t("Cancel")}
            </Button>
            <Button onClick={submit} disabled={!valid || busy}>
              {t("Record payment")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label={t("Amount")} htmlFor="sp-amount" hint={valid && owed > 0 && value > owed ? t("More than you owe: the extra is kept as credit.") : undefined}>
            <Input id="sp-amount" type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="num" />
          </Field>
          <Field label={t("Paid by")} htmlFor="sp-method">
            <Select id="sp-method" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
              {METHODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {t(m.label)}
                </option>
              ))}
            </Select>
          </Field>
          {method === "CASH" && hasShift ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={fromTill} onChange={(e) => setFromTill(e.target.checked)} className="size-4 accent-ink" />
              {t("Taken from the till (records a pay-out on your shift)")}
            </label>
          ) : null}
          <Field label={t("Reference (optional)")} htmlFor="sp-ref">
            <Input id="sp-ref" value={reference} maxLength={60} placeholder={t("e.g. bKash TrxID, cheque no.")} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <Field label={t("Note (optional)")} htmlFor="sp-note">
            <Input id="sp-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </>
  );
}

export function DeletePaymentButton({ id, label }: { id: string; label: string }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="no-print ml-2 text-faint hover:text-bad" aria-label={t("Remove payment")} title={t("Remove payment")}>
        <Trash2 className="inline size-3.5" />
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("Remove this payment?")}
        description={t("{label}. Use this only for a payment recorded by mistake; the amount goes back on what you owe.", { label })}
        confirmLabel={t("Remove payment")}
        danger
        onConfirm={async () => {
          const res = await api(`/api/supplier-payments/${id}`, { method: "DELETE" });
          if (!res.ok) return toast.error(res.error);
          toast.success(t("Payment removed"));
          setOpen(false);
          router.refresh();
        }}
      />
    </>
  );
}
