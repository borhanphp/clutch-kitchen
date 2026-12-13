"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog, Modal } from "@/components/modal";
import {
  Badge,
  BarList,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Pagination,
  Select,
  TableWrap,
  tbodyRow,
  td,
  th,
  theadRow,
} from "@/components/ui";
import { api } from "@/lib/client-api";
import { enumLabel } from "@/lib/format";
import { useT } from "@/components/i18n-provider";

const CATEGORIES = ["RENT", "UTILITIES", "WAGES", "SUPPLIES", "MISC"] as const;

type Expense = {
  id: string;
  category: string;
  amount: number;
  date: string;
  note: string | null;
  createdBy: string;
  branchId: string | null;
  branchName: string | null;
};
type Filters = { category: string; from: string; to: string; q: string; branch: string };

export function ExpensesClient({
  expenses,
  filters,
  page,
  pageCount,
  total,
  sum,
  byCategory,
  today,
  canAll,
}: {
  canAll: boolean;
  expenses: Expense[];
  filters: Filters;
  page: number;
  pageCount: number;
  total: number;
  sum: number;
  byCategory: { name: string; amount: number }[];
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const { fmt, branches } = useApp();
  const t = useT();
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const filtered = [filters.category, filters.from, filters.to, filters.q].some(Boolean);

  const href = (p: number) => {
    const params = new URLSearchParams(Object.entries({ ...filters, page: String(p) }).filter(([, v]) => v));
    return `/expenses?${params}`;
  };

  return (
    <div>
      <PageHeader
        title={t("Expenses")}
        description={t("Operating costs that come out of gross profit. Stock deliveries are tracked separately.")}
        actions={
          <Button icon={Plus} onClick={() => setEditing("new")}>
            {t("Expense")}
          </Button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <form className="mb-4 grid gap-2 rounded-card border border-line bg-surface p-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,160px))_1fr_auto]">
            {canAll ? (
              <Select name="branch" defaultValue={filters.branch} aria-label={t("Branch")}>
                <option value="all">{t("All branches")}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            ) : null}
            <Select name="category" defaultValue={filters.category} aria-label={t("Category")}>
              <option value="">{t("All categories")}</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(enumLabel(c))}
                </option>
              ))}
            </Select>
            <Input type="date" name="from" defaultValue={filters.from} aria-label={t("From date")} />
            <Input type="date" name="to" defaultValue={filters.to} aria-label={t("To date")} />
            <Input name="q" defaultValue={filters.q} placeholder={t("Search notes")} aria-label={t("Search notes")} />
            <div className="flex items-center gap-2">
              <Button type="submit">{t("Filter")}</Button>
              {filtered ? (
                <Link href="/expenses" className="text-[13px] text-muted hover:text-ink">
                  {t("Reset")}
                </Link>
              ) : null}
            </div>
          </form>

          {expenses.length === 0 ? (
            <EmptyState icon={Wallet} title={filtered ? t("No matching expenses") : t("No expenses recorded")} description={filtered ? t("Try different filters.") : t("Record rent, utilities, wages and other costs to see true net profit.")} />
          ) : (
            <TableWrap>
              <thead>
                <tr className={theadRow}>
                  <th className={th}>{t("Date")}</th>
                  <th className={th}>{t("Category")}</th>
                  <th className={th}>{t("Note")}</th>
                  <th className={th}>{t("By")}</th>
                  <th className={`${th} text-right`}>{t("Amount")}</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id} className={tbodyRow}>
                    <td className={`${td} whitespace-nowrap`}>{fmt.calendarDate(e.date)}</td>
                    <td className={td}>
                      <Badge>{t(enumLabel(e.category))}</Badge>
                    </td>
                    <td className={`${td} max-w-xs truncate text-muted`}>
                      {canAll ? <span className="mr-1.5 text-ink-2">{e.branchName ?? t("Whole restaurant")} ·</span> : null}
                      {e.note || "—"}
                    </td>
                    <td className={`${td} text-muted`}>{e.createdBy}</td>
                    <td className={`${td} num text-right font-medium`}>{fmt.money(e.amount)}</td>
                    <td className={`${td} text-right`}>
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(e)} aria-label={t("Edit expense")} />
                        <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDeleting(e)} aria-label={t("Delete expense")} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
          <Pagination page={page} pageCount={pageCount} total={total} hrefFor={href} noun={t("expenses")} t={t} />
        </div>

        <Card className="h-fit">
          <CardHeader title={filtered ? t("Filtered total") : t("All-time total")} />
          <p className="num -mt-2 mb-4 text-[28px] font-semibold tracking-tight">{fmt.money(sum)}</p>
          <BarList rows={byCategory.map((c) => ({ name: t(enumLabel(c.name)), amount: c.amount }))} format={fmt.money} />
        </Card>
      </div>

      {editing ? (
        <ExpenseModal
          expense={editing === "new" ? null : editing}
          today={today}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("Delete this expense?")}
        description={deleting ? `${t(enumLabel(deleting.category))} · ${fmt.money(deleting.amount)} · ${fmt.calendarDate(deleting.date)}. ${t("This can't be undone.")}` : null}
        confirmLabel={t("Delete")}
        danger
        onConfirm={async () => {
          if (!deleting) return;
          const res = await api(`/api/expenses/${deleting.id}`, { method: "DELETE" });
          if (!res.ok) return toast.error(res.error);
          toast.success(t("Expense deleted"));
          setDeleting(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function ExpenseModal({ expense, today, onClose, onSaved }: { expense: Expense | null; today: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const t = useT();
  const { branches, branch, user } = useApp();
  const [form, setForm] = useState({
    branchId: expense ? (expense.branchId ?? "") : (branch?.id ?? ""),
    category: expense?.category ?? "SUPPLIES",
    amount: expense ? String(expense.amount) : "",
    date: expense?.date ?? today,
    note: expense?.note ?? "",
  });
  const [busy, setBusy] = useState(false);
  const owner = user.role === "OWNER";
  const pickBranch = branches.length > 1 || owner;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = {
      category: form.category,
      amount: Number(form.amount),
      date: form.date,
      note: form.note || undefined,
      ...(pickBranch ? { branchId: form.branchId || null } : {}),
    };
    const res = expense ? await api(`/api/expenses/${expense.id}`, { method: "PATCH", body }) : await api("/api/expenses", { body });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(expense ? t("Expense updated") : t("Expense recorded"));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={expense ? t("Edit expense") : t("New expense")}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        {pickBranch ? (
          <Field label={t("Branch")} className="sm:col-span-2">
            <Select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
              {owner ? <option value="">{t("Whole restaurant")}</option> : null}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label={t("Category")}>
          <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(enumLabel(c))}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Amount")}>
          <Input type="number" step="0.01" min="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
        </Field>
        <Field label={t("Date")} className="sm:col-span-2">
          <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required max="2999-12-31" />
        </Field>
        <Field label={t("Note")} className="sm:col-span-2">
          <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={300} placeholder={t("e.g. November electricity bill")} />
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
