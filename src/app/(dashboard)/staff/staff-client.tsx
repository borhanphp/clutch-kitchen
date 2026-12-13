"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Role } from "@prisma/client";
import { KeyRound, Pencil, Plus, Power, ShieldCheck, Trash2 } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog, Modal } from "@/components/modal";
import {
  Badge,
  Button,
  Field,
  Input,
  PageHeader,
  Select,
  TableWrap,
  tbodyRow,
  td,
  th,
  theadRow,
} from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn, enumLabel } from "@/lib/format";
import { useT } from "@/components/i18n-provider";
import { loginLabel } from "@/lib/login-id";

type User = {
  id: string;
  email: string | null;
  phone: string | null;
  username: string | null;
  name: string;
  role: Role;
  active: boolean;
  branchIds: string[];
  orders: number;
  createdAt: string;
};

const ROLE_HELP: Record<Role, string> = {
  OWNER: "Everything, including settings, audit log and managing owners",
  MANAGER: "Menu, stock, expenses, full reports, voids and cashier accounts",
  CASHIER: "POS, orders, kitchen display and today's sales",
};
const PASSWORD_MIN = 8;

export function StaffClient({ users, currentUserId, assignable }: { users: User[]; currentUserId: string; assignable: Role[] }) {
  const router = useRouter();
  const toast = useToast();
  const { fmt, branches } = useApp();
  const t = useT();
  const multiBranch = branches.length > 1;
  const branchNames = (u: User) =>
    u.role === "OWNER"
      ? t("All branches")
      : branches.filter((b) => u.branchIds.includes(b.id)).map((b) => b.name).join(", ") || "—";
  const [editing, setEditing] = useState<User | "new" | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; label: string; run: () => Promise<void> } | null>(null);

  async function patch(user: User, body: object, success: string) {
    const res = await api(`/api/staff/${user.id}`, { method: "PATCH", body });
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(success);
    router.refresh();
    return true;
  }

  return (
    <div>
      <PageHeader
        title={t("Staff")}
        description={t("Accounts and what each role can do.")}
        actions={
          <Button icon={Plus} onClick={() => setEditing("new")}>
            {t("Staff member")}
          </Button>
        }
      />

      <div className="mb-4 grid gap-2 md:grid-cols-3">
        {(["OWNER", "MANAGER", "CASHIER"] as Role[]).map((r) => (
          <div key={r} className="rounded-xl border border-line bg-surface px-3.5 py-2.5">
            <p className="text-[13px] font-medium">{t(enumLabel(r))}</p>
            <p className="text-[12.5px] text-muted">{t(ROLE_HELP[r])}</p>
          </div>
        ))}
      </div>

      <TableWrap>
        <thead>
          <tr className={theadRow}>
            <th className={th}>{t("Name")}</th>
            <th className={th}>{t("Role")}</th>
            {multiBranch ? <th className={th}>{t("Branches")}</th> : null}
            <th className={th}>{t("Status")}</th>
            <th className={th}>{t("Joined")}</th>
            <th className={th} />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const self = u.id === currentUserId;
            const manageable = !self && assignable.includes(u.role);
            return (
              <tr key={u.id} className={cn(tbodyRow, !u.active && "opacity-60")}>
                <td className={td}>
                  <p className="flex items-center gap-2 font-medium">
                    {u.name}
                    {self ? <Badge tone="accent">{t("You")}</Badge> : null}
                  </p>
                  <p className="text-[12.5px] text-muted">{loginLabel(u)}</p>
                </td>
                <td className={td}>
                  <Badge tone={u.role === "OWNER" ? "info" : "neutral"} icon={u.role === "OWNER" ? ShieldCheck : undefined}>
                    {t(enumLabel(u.role))}
                  </Badge>
                </td>
                {multiBranch ? <td className={`${td} text-[13px] text-ink-2`}>{branchNames(u)}</td> : null}
                <td className={td}>{u.active ? <Badge tone="good">{t("Active")}</Badge> : <Badge tone="bad">{t("Deactivated")}</Badge>}</td>
                <td className={`${td} text-muted`}>{fmt.date(u.createdAt)}</td>
                <td className={`${td} text-right`}>
                  {manageable ? (
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(u)} aria-label={t("Edit {name}", { name: u.name })} />
                      <Button size="sm" variant="ghost" icon={KeyRound} onClick={() => setResetting(u)} aria-label={t("Reset password for {name}", { name: u.name })} />
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Power}
                        aria-label={u.active ? t("Deactivate {name}", { name: u.name }) : t("Reactivate {name}", { name: u.name })}
                        onClick={() =>
                          u.active
                            ? setConfirm({
                                title: t("Deactivate {name}?", { name: u.name }),
                                body: t("They will be signed out on their next action and can't sign in. Their sales history is kept."),
                                label: t("Deactivate"),
                                run: async () => {
                                  if (await patch(u, { active: false }, t("{name} deactivated", { name: u.name }))) setConfirm(null);
                                },
                              })
                            : patch(u, { active: true }, t("{name} reactivated", { name: u.name }))
                        }
                      />
                      {u.orders === 0 ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={Trash2}
                          aria-label={t("Delete {name}", { name: u.name })}
                          onClick={() =>
                            setConfirm({
                              title: t("Delete {name}?", { name: u.name }),
                              body: t("This permanently removes the account."),
                              label: t("Delete"),
                              run: async () => {
                                const res = await api(`/api/staff/${u.id}`, { method: "DELETE" });
                                if (!res.ok) return toast.error(res.error);
                                toast.success(t("{name} deleted", { name: u.name }));
                                setConfirm(null);
                                router.refresh();
                              },
                            })
                          }
                        />
                      ) : null}
                    </div>
                  ) : self ? (
                    <a href="/account" className="text-[13px] text-ember-600 hover:underline">
                      {t("My account")}
                    </a>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>

      {editing ? (
        <UserModal
          user={editing === "new" ? null : editing}
          assignable={assignable}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
      {resetting ? <ResetModal user={resetting} onClose={() => setResetting(null)} /> : null}
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm?.run()}
        title={confirm?.title ?? ""}
        description={confirm?.body}
        confirmLabel={confirm?.label}
        danger
      />
    </div>
  );
}

function UserModal({ user, assignable, onClose, onSaved }: { user: User | null; assignable: Role[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const t = useT();
  const { branches, branch } = useApp();
  const [branchIds, setBranchIds] = useState<string[]>(
    user ? user.branchIds.filter((id) => branches.some((b) => b.id === id)) : branch ? [branch.id] : [],
  );
  const [form, setForm] = useState({
    name: user?.name ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    username: user?.username ?? "",
    password: "",
    role: (user?.role ?? assignable[assignable.length - 1]) as Role,
  });
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    if (!form.email.trim() && !form.phone.trim() && !form.username.trim()) {
      setBusy(false);
      return toast.error(t("Give an email, mobile number or username to sign in with"));
    }
    const pickBranches = form.role !== "OWNER" && branches.length > 1;
    if (pickBranches && !branchIds.length) {
      setBusy(false);
      return toast.error(t("Give access to at least one branch"));
    }
    const login = { email: form.email, phone: form.phone, username: form.username };
    const withBranches = pickBranches ? { branchIds } : {};
    const res = user
      ? await api(`/api/staff/${user.id}`, { method: "PATCH", body: { name: form.name, role: form.role, ...login, ...withBranches } })
      : await api("/api/staff", { body: { ...form, ...withBranches } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(user ? t("{name} updated", { name: form.name }) : t("Account created for {name}", { name: form.name }));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={user ? t("Edit {name}", { name: user.name }) : t("New staff member")}>
      <form onSubmit={save} className="space-y-3">
        <Field label={t("Full name")}>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} />
        </Field>
        <p className="text-[12.5px] text-muted">{t("They can sign in with any one of these. Fill in at least one.")}</p>
        <Field label={t("Mobile number")}>
          <Input type="tel" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="off" />
        </Field>
        <Field label={t("Email")}>
          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="off" />
        </Field>
        <Field label={t("Username")} hint={t("3–30 letters, digits, dots, dashes or underscores")}>
          <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoComplete="off" maxLength={30} />
        </Field>
        {!user ? (
          <>
            <Field label={t("Temporary password")} hint={t("At least {n} characters. Ask them to change it from My account.", { n: PASSWORD_MIN })}>
              <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={PASSWORD_MIN} autoComplete="new-password" />
            </Field>
          </>
        ) : null}
        <Field label={t("Role")} hint={t(ROLE_HELP[form.role])}>
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            {assignable.map((r) => (
              <option key={r} value={r}>
                {t(enumLabel(r))}
              </option>
            ))}
          </Select>
        </Field>
        {form.role !== "OWNER" && branches.length > 1 ? (
          <fieldset>
            <legend className="mb-1.5 block text-[13px] font-medium text-ink-2">{t("Branches they work in")}</legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {branches.map((b) => (
                <label key={b.id} className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-[13px]">
                  <input
                    type="checkbox"
                    checked={branchIds.includes(b.id)}
                    onChange={(e) =>
                      setBranchIds((ids) => (e.target.checked ? [...ids, b.id] : ids.filter((id) => id !== b.id)))
                    }
                  />
                  {b.name}
                  <span className="ml-auto text-[11.5px] text-faint">{b.code}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t("Saving…") : user ? t("Save") : t("Create account")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ResetModal({ user, onClose }: { user: User; onClose: () => void }) {
  const toast = useToast();
  const t = useT();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api(`/api/staff/${user.id}`, { method: "PATCH", body: { password } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Password reset for {name}", { name: user.name }));
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={t("Reset password for {name}", { name: user.name })} size="sm">
      <form onSubmit={save} className="space-y-3">
        <Field label={t("New password")} hint={t("At least {n} characters. Share it with them privately.", { n: PASSWORD_MIN })}>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={PASSWORD_MIN} autoComplete="new-password" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy || password.length < PASSWORD_MIN}>
            {busy ? t("Saving…") : t("Reset password")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
