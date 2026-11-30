"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, Pencil, Phone, Plus, RotateCcw, Trash2, Truck, User } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, TextArea } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import { useT } from "@/components/i18n-provider";

type Supplier = {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  active: boolean;
  items: number;
  deliveries: number;
  lastDelivery: string | null;
};

export function SuppliersClient({ suppliers }: { suppliers: Supplier[] }) {
  const router = useRouter();
  const toast = useToast();
  const { fmt } = useApp();
  const t = useT();
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const [removing, setRemoving] = useState<Supplier | null>(null);

  async function reactivate(s: Supplier) {
    const res = await api(`/api/suppliers/${s.id}`, { method: "PATCH", body: { active: true } });
    if (!res.ok) return toast.error(res.error);
    toast.success(t("{name} reactivated", { name: s.name }));
    router.refresh();
  }

  return (
    <div>
      <PageHeader
        title={t("Suppliers")}
        description={t("Who you buy from, and how to reach them.")}
        actions={
          <Button icon={Plus} onClick={() => setEditing("new")}>
            {t("Supplier")}
          </Button>
        }
      />
      {suppliers.length === 0 ? (
        <EmptyState icon={Truck} title={t("No suppliers yet")} description={t("Add suppliers to link them to stock items and deliveries.")} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {suppliers.map((s) => (
            <Card key={s.id} className={cn(!s.active && "opacity-60")}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{s.name}</h2>
                  <p className="text-[12.5px] text-muted">
                    {t("{items} stock item(s) · {deliveries} deliveries", { items: s.items, deliveries: s.deliveries })}
                    {s.lastDelivery ? ` · ${t("last {date}", { date: fmt.date(s.lastDelivery) })}` : ""}
                  </p>
                </div>
                {!s.active ? <Badge>{t("Inactive")}</Badge> : null}
              </div>
              <ul className="mt-3 space-y-1 text-[13px] text-ink-2">
                {s.contactName ? (
                  <li className="flex items-center gap-2">
                    <User className="size-3.5 text-faint" aria-hidden /> {s.contactName}
                  </li>
                ) : null}
                {s.phone ? (
                  <li className="flex items-center gap-2">
                    <Phone className="size-3.5 text-faint" aria-hidden />
                    <a href={`tel:${s.phone}`} className="hover:underline">
                      {s.phone}
                    </a>
                  </li>
                ) : null}
                {s.email ? (
                  <li className="flex items-center gap-2">
                    <Mail className="size-3.5 text-faint" aria-hidden />
                    <a href={`mailto:${s.email}`} className="hover:underline">
                      {s.email}
                    </a>
                  </li>
                ) : null}
              </ul>
              {s.notes ? <p className="mt-2 text-[12.5px] text-muted">{s.notes}</p> : null}
              <div className="mt-4 flex gap-1.5 border-t border-line pt-3">
                {s.active ? (
                  <>
                    <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(s)}>
                      {t("Edit")}
                    </Button>
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setRemoving(s)}>
                      {s.deliveries ? t("Deactivate") : t("Delete")}
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => reactivate(s)}>
                    {t("Reactivate")}
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {editing ? (
        <SupplierModal
          supplier={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={removing?.deliveries ? t("Deactivate {name}?", { name: removing?.name ?? "" }) : t("Delete {name}?", { name: removing?.name ?? "" })}
        description={removing?.deliveries ? t("Suppliers with delivery history are kept for records and hidden from pickers.") : t("This supplier has no deliveries and will be deleted.")}
        confirmLabel={removing?.deliveries ? t("Deactivate") : t("Delete")}
        danger
        onConfirm={async () => {
          if (!removing) return;
          const res = await api(`/api/suppliers/${removing.id}`, { method: "DELETE" });
          if (!res.ok) return toast.error(res.error);
          toast.success(t("{name} removed", { name: removing.name }));
          setRemoving(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function SupplierModal({ supplier, onClose, onSaved }: { supplier: Supplier | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const t = useT();
  const [form, setForm] = useState({
    name: supplier?.name ?? "",
    contactName: supplier?.contactName ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    notes: supplier?.notes ?? "",
  });
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = supplier ? await api(`/api/suppliers/${supplier.id}`, { method: "PATCH", body: form }) : await api("/api/suppliers", { body: form });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(supplier ? t("Supplier updated") : t("Supplier added"));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={supplier ? t("Edit {name}", { name: supplier.name }) : t("New supplier")}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Company name")} className="sm:col-span-2">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} />
        </Field>
        <Field label={t("Contact person")}>
          <Input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} maxLength={80} />
        </Field>
        <Field label={t("Phone")}>
          <Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={40} />
        </Field>
        <Field label={t("Email")} className="sm:col-span-2">
          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label={t("Notes")} className="sm:col-span-2" hint={t("Delivery days, payment terms, minimum order…")}>
          <TextArea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t("Saving…") : t("Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
