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
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const [removing, setRemoving] = useState<Supplier | null>(null);

  async function reactivate(s: Supplier) {
    const res = await api(`/api/suppliers/${s.id}`, { method: "PATCH", body: { active: true } });
    if (!res.ok) return toast.error(res.error);
    toast.success(`${s.name} reactivated`);
    router.refresh();
  }

  return (
    <div>
      <PageHeader
        title="Suppliers"
        description="Who you buy from, and how to reach them."
        actions={
          <Button icon={Plus} onClick={() => setEditing("new")}>
            Supplier
          </Button>
        }
      />
      {suppliers.length === 0 ? (
        <EmptyState icon={Truck} title="No suppliers yet" description="Add suppliers to link them to stock items and deliveries." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {suppliers.map((s) => (
            <Card key={s.id} className={cn(!s.active && "opacity-60")}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{s.name}</h2>
                  <p className="text-[12.5px] text-muted">
                    {s.items} stock item(s) · {s.deliveries} deliveries
                    {s.lastDelivery ? ` · last ${fmt.date(s.lastDelivery)}` : ""}
                  </p>
                </div>
                {!s.active ? <Badge>Inactive</Badge> : null}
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
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setRemoving(s)}>
                      {s.deliveries ? "Deactivate" : "Delete"}
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => reactivate(s)}>
                    Reactivate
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
        title={`${removing?.deliveries ? "Deactivate" : "Delete"} ${removing?.name}?`}
        description={removing?.deliveries ? "Suppliers with delivery history are kept for records and hidden from pickers." : "This supplier has no deliveries and will be deleted."}
        confirmLabel={removing?.deliveries ? "Deactivate" : "Delete"}
        danger
        onConfirm={async () => {
          if (!removing) return;
          const res = await api(`/api/suppliers/${removing.id}`, { method: "DELETE" });
          if (!res.ok) return toast.error(res.error);
          toast.success(`${removing.name} removed`);
          setRemoving(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function SupplierModal({ supplier, onClose, onSaved }: { supplier: Supplier | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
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
    toast.success(supplier ? "Supplier updated" : "Supplier added");
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={supplier ? `Edit ${supplier.name}` : "New supplier"}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Company name" className="sm:col-span-2">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} />
        </Field>
        <Field label="Contact person">
          <Input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} maxLength={80} />
        </Field>
        <Field label="Phone">
          <Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={40} />
        </Field>
        <Field label="Email" className="sm:col-span-2">
          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Notes" className="sm:col-span-2" hint="Delivery days, payment terms, minimum order…">
          <TextArea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
