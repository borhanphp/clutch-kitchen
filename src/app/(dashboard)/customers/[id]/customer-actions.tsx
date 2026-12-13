"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Button, Field, Input, TextArea } from "@/components/ui";
import { api } from "@/lib/client-api";
import { phoneProblem } from "@/lib/phone";

type Form = { id: string; name: string; phone: string; email: string; address: string; note: string };

export function CustomerActions({ customer, canEdit, canDelete }: { customer: Form; canEdit: boolean; canDelete: boolean }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState(customer);
  const phoneError = phoneProblem(form.phone);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { id, ...body } = form;
    const res = await api(`/api/customers/${id}`, { method: "PATCH", body, refresh: true });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Customer updated"));
    setEditing(false);
  }

  return (
    <>
      {canEdit ? (
        <Button
          variant="secondary"
          icon={Pencil}
          onClick={() => {
            setForm(customer);
            setEditing(true);
          }}
        >
          {t("Edit")}
        </Button>
      ) : null}
      {canDelete ? (
        <Button variant="ghost" icon={Trash2} onClick={() => setDeleting(true)}>
          {t("Delete")}
        </Button>
      ) : null}

      <Modal open={editing} onClose={() => setEditing(false)} title={t("Edit customer")}>
        <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Name")}>
            <Input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label={t("Phone")} error={phoneError ? t(phoneError) : null}>
            <Input type="tel" required value={form.phone} maxLength={30} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label={t("Email")} className="sm:col-span-2">
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label={t("Address")} className="sm:col-span-2" hint={t("For delivery orders.")}>
            <TextArea rows={2} value={form.address} maxLength={300} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label={t("Note")} className="sm:col-span-2" hint={t("Allergies, preferences, birthday…")}>
            <TextArea rows={2} value={form.note} maxLength={500} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
            <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={busy || !!phoneError}>
              {busy ? t("Saving…") : t("Save")}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={t("Delete this customer?")}
        description={t("Their name, phone and notes are removed. Their past orders stay in your sales, without a name.")}
        confirmLabel={t("Delete")}
        danger
        onConfirm={async () => {
          const res = await api(`/api/customers/${customer.id}`, { method: "DELETE" });
          if (!res.ok) return toast.error(res.error);
          toast.success(t("Customer deleted"));
          router.push("/customers");
          router.refresh();
        }}
      />
    </>
  );
}

/** Manager tool to give or take back points, with a reason that shows in the history. */
export function PointsAdjust({ customerId, balance }: { customerId: string; balance: number }) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const n = Math.floor(Number(points) || 0);
  const valid = n > 0 && note.trim().length >= 3 && (mode === "add" || n <= balance);

  async function save() {
    if (!valid) return;
    setBusy(true);
    const res = await api(`/api/customers/${customerId}/points`, { body: { points: mode === "add" ? n : -n, note }, refresh: true });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Points updated"));
    setOpen(false);
    setPoints("");
    setNote("");
  }

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        {t("Adjust points")}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t("Adjust points")}
        description={t(balance === 1 ? "Balance: {n} point" : "Balance: {n} points", { n: balance })}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              {t("Cancel")}
            </Button>
            <Button onClick={save} disabled={!valid || busy}>
              {t("Save")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="inline-flex rounded-lg border border-line bg-sunken p-0.5">
            {(
              [
                { id: "add", label: "Give points" },
                { id: "remove", label: "Take points" },
              ] as const
            ).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setMode(o.id)}
                className={`rounded-md px-3 py-1.5 text-[13px] font-medium ${mode === o.id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
              >
                {t(o.label)}
              </button>
            ))}
          </div>
          <Field label={t("Points")} hint={mode === "remove" && n > balance ? t(balance === 1 ? "They only have {n} point." : "They only have {n} points.", { n: balance }) : undefined}>
            <Input type="number" min="1" step="1" value={points} onChange={(e) => setPoints(e.target.value)} className="num" />
          </Field>
          <Field label={t("Reason")}>
            <Input value={note} maxLength={200} placeholder={t("e.g. Sorry for the late order")} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </>
  );
}

