"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Globe, RefreshCw, Star, Trash2 } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useT } from "@/components/i18n-provider";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Badge, Button, Card, CardHeader, EmptyState, Input, PageHeader } from "@/components/ui";
import { api } from "@/lib/client-api";

type Domain = {
  id: string;
  hostname: string;
  verifiedAt: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  verifyToken: string;
  isPrimary: boolean;
  createdAt: string;
};

export function DomainsClient({
  subdomain,
  cnameTarget,
  serverIps,
  txtPrefix,
  domains,
}: {
  subdomain: string;
  cnameTarget: string;
  serverIps: string[];
  txtPrefix: string;
  domains: Domain[];
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { fmt } = useApp();
  const [hostname, setHostname] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Domain | null>(null);

  async function call(id: string, url: string, init: { method: string; body?: unknown }, ok: string) {
    setBusy(id);
    const res = await api<Domain>(url, init);
    setBusy(null);
    if (!res.ok) return toast.error(res.error);
    if (init.body && typeof init.body === "object" && "action" in init.body && res.data && !res.data.verifiedAt) {
      toast.error(res.data.lastError ?? t("Not verified yet"));
    } else {
      toast.success(ok);
    }
    router.refresh();
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy("new");
    const res = await api<Domain>("/api/domains", { body: { hostname } });
    setBusy(null);
    if (!res.ok) return toast.error(res.error);
    setHostname("");
    toast.success(res.data.verifiedAt ? t("{host} added and verified", { host: res.data.hostname }) : t("{host} added. Set up its DNS, then verify.", { host: res.data.hostname }));
    router.refresh();
  }

  return (
    <div className="max-w-4xl">
      <PageHeader
        title={t("Domains")}
        description={t("Your restaurant always opens at {sub}. You can also use your own domain, at no extra cost.", { sub: subdomain })}
      />

      <Card className="mb-4">
        <CardHeader title={t("Add your own domain")} description={t("For example pos.yourrestaurant.com, or yourrestaurant.com for the online menu.")} />
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <Input value={hostname} onChange={(e) => setHostname(e.target.value)} placeholder="pos.yourrestaurant.com" className="max-w-sm" required />
          <Button type="submit" disabled={busy === "new"}>
            {busy === "new" ? t("Adding…") : t("Add domain")}
          </Button>
        </form>
        <div className="mt-4 space-y-1.5 rounded-xl bg-sunken px-4 py-3 text-[13px] text-ink-2">
          <p className="font-medium text-ink">{t("Then add one DNS record where you bought the domain:")}</p>
          <p>
            {t("A subdomain such as pos.yourrestaurant.com: a CNAME record pointing to")} <code className="num font-semibold">{cnameTarget}</code>
          </p>
          {serverIps.length ? (
            <p>
              {t("The domain itself (yourrestaurant.com): an A record pointing to")} <code className="num font-semibold">{serverIps.join(", ")}</code>
            </p>
          ) : null}
          <p className="text-muted">{t("Using Cloudflare's proxy? Add the TXT record shown under the domain instead.")}</p>
        </div>
      </Card>

      {domains.length === 0 ? (
        <EmptyState icon={Globe} title={t("No custom domains")} description={t("Staff and guests use {sub} until you add one.", { sub: subdomain })} />
      ) : (
        <ul className="space-y-3">
          {domains.map((d) => (
            <li key={d.id} className="rounded-card border border-line bg-surface px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="num font-semibold">{d.hostname}</p>
                {d.verifiedAt ? (
                  <Badge tone="good" icon={CheckCircle2}>
                    {t("Verified")}
                  </Badge>
                ) : (
                  <Badge tone="warn">{t("Waiting for DNS")}</Badge>
                )}
                {d.isPrimary ? (
                  <Badge tone="accent" icon={Star}>
                    {t("Main address")}
                  </Badge>
                ) : null}
                <div className="ml-auto flex gap-1">
                  <Button size="sm" variant="secondary" icon={RefreshCw} disabled={busy === d.id} onClick={() => call(d.id, `/api/domains/${d.id}`, { method: "PATCH", body: { action: "verify" } }, t("{host} is verified", { host: d.hostname }))}>
                    {t("Check DNS")}
                  </Button>
                  {d.verifiedAt ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy === d.id}
                      onClick={() => call(d.id, `/api/domains/${d.id}`, { method: "PATCH", body: { primary: !d.isPrimary } }, d.isPrimary ? t("Main address cleared") : t("{host} is now the main address", { host: d.hostname }))}
                    >
                      {d.isPrimary ? t("Unset main") : t("Make main")}
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setRemoving(d)} aria-label={t("Remove {host}", { host: d.hostname })} />
                </div>
              </div>
              {!d.verifiedAt ? (
                <div className="mt-2 space-y-1 text-[12.5px] text-ink-2">
                  {d.lastError ? <p className="text-warn">{t(d.lastError)}</p> : null}
                  <p>
                    CNAME <code className="num">{d.hostname}</code> → <code className="num">{cnameTarget}</code>
                  </p>
                  <p>
                    {t("or")} TXT <code className="num">{`${txtPrefix}.${d.hostname}`}</code> = <code className="num select-all">{d.verifyToken}</code>
                  </p>
                </div>
              ) : null}
              {d.lastCheckedAt ? <p className="mt-1 text-[12px] text-faint">{t("Last checked {when}", { when: fmt.dateTime(d.lastCheckedAt) })}</p> : null}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t("Remove {host}?", { host: removing?.hostname ?? "" })}
        description={t("The domain stops opening your restaurant straight away. {sub} keeps working.", { sub: subdomain })}
        confirmLabel={t("Remove")}
        danger
        onConfirm={async () => {
          if (!removing) return;
          await call(removing.id, `/api/domains/${removing.id}`, { method: "DELETE" }, t("{host} removed", { host: removing.hostname }));
          setRemoving(null);
        }}
      />
    </div>
  );
}
