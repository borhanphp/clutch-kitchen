"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast";
import { Button, Card, CardHeader, Field, Input } from "@/components/ui";
import { api } from "@/lib/client-api";
import { useT } from "@/components/i18n-provider";
import { ThemePicker } from "@/components/theme-picker";

const PASSWORD_MIN = 8;

export function AccountForms({ name: initialName }: { name: string }) {
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const [name, setName] = useState(initialName);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState<"name" | "pw" | null>(null);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setBusy("name");
    const res = await api("/api/account", { method: "PATCH", body: { name } });
    setBusy(null);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Name updated"));
    router.refresh();
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pw.next !== pw.confirm) return toast.error(t("New passwords don't match"));
    setBusy("pw");
    const res = await api("/api/account", {
      method: "PATCH",
      body: { currentPassword: pw.current, newPassword: pw.next },
    });
    setBusy(null);
    if (!res.ok) return toast.error(res.error);
    setPw({ current: "", next: "", confirm: "" });
    toast.success(t("Password changed"));
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={t("Appearance")} description={t("Light or dark screens. Saved on this device only.")} />
        <ThemePicker />
      </Card>
      <Card>
        <CardHeader title={t("Profile")} />
        <form onSubmit={saveName} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label={t("Display name")} className="flex-1">
            <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          </Field>
          <Button type="submit" disabled={busy === "name" || name.trim() === initialName}>
            {t("Save")}
          </Button>
        </form>
      </Card>
      <Card>
        <CardHeader title={t("Change password")} description={t("Use at least {n} characters.", { n: PASSWORD_MIN })} />
        <form onSubmit={savePassword} className="space-y-3">
          <Field label={t("Current password")}>
            <Input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required autoComplete="current-password" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("New password")}>
              <Input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required minLength={PASSWORD_MIN} autoComplete="new-password" />
            </Field>
            <Field label={t("Confirm new password")}>
              <Input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required minLength={PASSWORD_MIN} autoComplete="new-password" />
            </Field>
          </div>
          <Button type="submit" disabled={busy === "pw"}>
            {busy === "pw" ? t("Saving…") : t("Change password")}
          </Button>
        </form>
      </Card>
    </div>
  );
}
