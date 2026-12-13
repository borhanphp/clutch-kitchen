"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Pencil, Plus } from "lucide-react";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { Modal } from "@/components/modal";
import { Badge, Button, EmptyState, Field, Input, PageHeader, TableWrap, TextArea, tbodyRow, td, th, theadRow } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";

type Branch = {
  id: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  receiptFooter: string | null;
  acceptsOnline: boolean;
  active: boolean;
  sortOrder: number;
  staff: number;
  createdAt: string;
};

export function BranchesClient({ branches }: { branches: Branch[] }) {
  const t = useT();
  const router = useRouter();
  const [editing, setEditing] = useState<Branch | "new" | null>(null);

  return (
    <div>
      <PageHeader
        title={t("Branches")}
        description={t("Each branch has its own stock, tables, cash drawers and order numbers. The package price covers one branch; each extra branch is billed monthly.")}
        actions={
          <Button icon={Plus} onClick={() => setEditing("new")}>
            {t("Branch")}
          </Button>
        }
      />
      {branches.length === 0 ? (
        <EmptyState icon={Building2} title={t("No branches yet")} />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Branch")}</th>
              <th className={th}>{t("Code")}</th>
              <th className={th}>{t("Contact")}</th>
              <th className={th}>{t("Staff")}</th>
              <th className={th}>{t("Status")}</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {branches.map((b) => (
              <tr key={b.id} className={cn(tbodyRow, !b.active && "opacity-60")}>
                <td className={td}>
                  <p className="font-medium">{b.name}</p>
                  {b.address ? <p className="text-[12.5px] text-muted">{b.address}</p> : null}
                </td>
                <td className={`${td} num`}>{b.code}</td>
                <td className={`${td} text-[13px] text-ink-2`}>{b.phone ?? "—"}</td>
                <td className={`${td} num`}>{b.staff}</td>
                <td className={td}>
                  <div className="flex flex-wrap gap-1">
                    {b.active ? <Badge tone="good">{t("Open")}</Badge> : <Badge tone="bad">{t("Closed")}</Badge>}
                    {b.active && b.acceptsOnline ? <Badge tone="info">{t("Online orders")}</Badge> : null}
                  </div>
                </td>
                <td className={`${td} text-right`}>
                  <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(b)} aria-label={t("Edit {name}", { name: b.name })} />
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      {editing ? (
        <BranchModal
          branch={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function BranchModal({ branch, onClose, onSaved }: { branch: Branch | null; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: branch?.name ?? "",
    code: branch?.code ?? "",
    address: branch?.address ?? "",
    phone: branch?.phone ?? "",
    receiptFooter: branch?.receiptFooter ?? "",
    acceptsOnline: branch?.acceptsOnline ?? true,
    active: branch?.active ?? true,
    sortOrder: branch?.sortOrder ?? 0,
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = branch
      ? await api(`/api/branches/${branch.id}`, { method: "PATCH", body: form })
      : await api("/api/branches", { body: form });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(branch ? t("{name} updated", { name: form.name }) : t("Branch {name} opened", { name: form.name }));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={branch ? t("Edit {name}", { name: branch.name }) : t("New branch")}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
          <Field label={t("Name")}>
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={60} placeholder={t("e.g. Dhanmondi")} />
          </Field>
          <Field label={t("Code")} hint={t("On receipts: DHN-1091")}>
            <Input
              value={form.code}
              onChange={(e) => set("code", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              required
              minLength={2}
              maxLength={6}
            />
          </Field>
        </div>
        <Field label={t("Address")}>
          <Input value={form.address} onChange={(e) => set("address", e.target.value)} maxLength={200} />
        </Field>
        <Field label={t("Phone")}>
          <Input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} maxLength={30} />
        </Field>
        <Field label={t("Receipt footer")} hint={t("Printed on this branch's receipts, under the restaurant's own footer.")}>
          <TextArea rows={2} value={form.receiptFooter} onChange={(e) => set("receiptFooter", e.target.value)} maxLength={300} />
        </Field>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={form.acceptsOnline} onChange={(e) => set("acceptsOnline", e.target.checked)} />
          {t("Takes online orders from the website")}
        </label>
        {branch ? (
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
            {t("Open (closed branches keep their history but take no orders)")}
          </label>
        ) : (
          <p className="text-[12.5px] text-muted">
            {t("The branch starts with zero stock of every ingredient. Record a delivery or a stock count to fill it.")}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t("Saving…") : branch ? t("Save") : t("Open branch")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
