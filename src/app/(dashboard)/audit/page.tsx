import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { History } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { makeFormatter } from "@/lib/format";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Select,
  TableWrap,
  tbodyRow,
  td,
  th,
  theadRow,
  type Tone,
} from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Audit log");
const PAGE_SIZE = 50;

const ENTITIES = ["Order", "MenuItem", "Category", "InventoryItem", "StockCount", "StockTransfer", "Shift", "Customer", "PurchaseOrder", "Purchase", "Supplier", "Expense", "User", "Branch", "Domain", "Setting"];
const toneFor = (action: string): Tone =>
  /void|delete|waste|deactivate/.test(action) ? "bad" : /create|receive/.test(action) ? "good" : /settings|staff|password/.test(action) ? "info" : "neutral";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; user?: string; q?: string; page?: string }>;
}) {
  await requireCapability("audit");
  const sp = await searchParams;
  const fmt = makeFormatter(await getSettings());
  const t = await getT();
  const page = Math.max(Number(sp.page) || 1, 1);

  const where: Prisma.AuditLogWhereInput = {};
  if (sp.entity && ENTITIES.includes(sp.entity)) where.entity = sp.entity;
  if (sp.user) where.userId = sp.user;
  if (sp.q) where.summary = { contains: sp.q, mode: "insensitive" };

  const [logs, total, users] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: { user: { select: { name: true } }, branch: { select: { name: true } } },
    }),
    prisma.auditLog.count({ where }),
    prisma.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const href = (p: number) => {
    const params = new URLSearchParams(Object.entries({ ...sp, page: String(p) }).filter(([, v]) => v) as [string, string][]);
    return `/audit?${params}`;
  };

  return (
    <div>
      <PageHeader title={t("Audit log")} description={t("Who changed what: prices, stock, voids, discounts, staff and settings.")} />
      <form className="mb-4 grid gap-2 rounded-card border border-line bg-surface p-3 sm:grid-cols-[170px_170px_1fr_auto]">
        <Select name="entity" defaultValue={sp.entity ?? ""} aria-label={t("Area")}>
          <option value="">{t("All areas")}</option>
          {ENTITIES.map((e) => (
            <option key={e} value={e}>
              {t(e.replace(/([a-z])([A-Z])/g, "$1 $2"))}
            </option>
          ))}
        </Select>
        <Select name="user" defaultValue={sp.user ?? ""} aria-label={t("Staff member")}>
          <option value="">{t("Everyone")}</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </Select>
        <Input name="q" defaultValue={sp.q} placeholder={t("Search descriptions")} aria-label={t("Search")} />
        <div className="flex items-center gap-2">
          <Button type="submit">{t("Filter")}</Button>
          <Link href="/audit" className="text-[13px] text-muted hover:text-ink">
            {t("Reset")}
          </Link>
        </div>
      </form>

      {logs.length === 0 ? (
        <EmptyState icon={History} title={t("No activity recorded")} description={t("Changes made from now on will appear here.")} />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("When")}</th>
              <th className={th}>{t("Who")}</th>
              <th className={th}>{t("Action")}</th>
              <th className={th}>{t("Details")}</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className={tbodyRow}>
                <td className={`${td} whitespace-nowrap text-muted`}>{fmt.dateTime(l.createdAt)}</td>
                <td className={`${td} whitespace-nowrap`}>
                  {l.user?.name ?? <span className="text-faint">{t("Deleted user")}</span>}
                  {l.branch ? <p className="text-[12px] text-faint">{l.branch.name}</p> : null}
                </td>
                <td className={td}>
                  <Badge tone={toneFor(l.action)}>{l.action}</Badge>
                </td>
                <td className={td}>
                  {(l.entity === "Order" || l.entity === "StockCount" || l.entity === "Shift" || l.entity === "PurchaseOrder" || l.entity === "Customer" || l.entity === "PriceRule") && l.entityId ? (
                    <Link
                      href={
                        l.entity === "Order"
                          ? `/orders/${l.entityId}`
                          : l.entity === "Shift"
                            ? `/shifts/${l.entityId}`
                            : l.entity === "PurchaseOrder"
                              ? `/purchases/orders/${l.entityId}`
                              : l.entity === "Customer"
                                ? `/customers/${l.entityId}`
                                : l.entity === "PriceRule"
                                  ? "/menu/specials"
                                  : `/inventory/counts/${l.entityId}`
                      }
                      className="hover:text-ember-600 hover:underline"
                    >
                      {l.summary}
                    </Link>
                  ) : (
                    l.summary
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={page} pageCount={Math.ceil(total / PAGE_SIZE)} total={total} hrefFor={href} noun={t("entries")} t={t} />
    </div>
  );
}
