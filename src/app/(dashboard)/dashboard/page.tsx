import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  ChefHat,
  CircleDollarSign,
  Receipt,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import { requireSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { getSettings } from "@/lib/settings";
import { resolveRange } from "@/lib/dates";
import { getReport } from "@/lib/reports";
import { getExpiryList } from "@/lib/expiry";
import { makeFormatter, enumLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { Badge, ButtonLink, Card, CardHeader, PageHeader, Stat } from "@/components/ui";
import { SalesChart } from "@/components/sales-chart";
import { getT, titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Dashboard");

export default async function DashboardPage() {
  const session = await requireSession();
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();
  const full = can(session.user.role, "reports:full");

  const range = resolveRange("today", null, null, settings.timezone);
  const branchId = await currentBranchId();
  const [report, stocked, recentOrders, kitchenQueue, expiring] = await Promise.all([
    // The dashboard follows the branch being worked in; reports compare branches.
    getReport(range, settings.timezone, { includeProfit: full, where: { branchId } }),
    prisma.inventoryItem.findMany({
      where: { archived: false },
      select: { id: true, name: true, reorderLevel: true, unit: true, ...withStock(branchId) },
      orderBy: { name: "asc" },
    }),
    prisma.order.findMany({
      where: { branchId },
      take: 6,
      orderBy: { createdAt: "desc" },
      include: { createdBy: { select: { name: true } } },
    }),
    prisma.order.count({
      where: {
        branchId,
        status: { in: ["COMPLETED", "OPEN"] },
        kitchenStatus: { in: ["NEW", "PREPARING"] },
        OR: [{ source: "POS" }, { acceptedAt: { not: null } }],
      },
    }),
    getExpiryList(settings, { withinDays: settings.expiryWarnDays }),
  ]);
  // Items at or below their reorder level in this branch.
  const inventory = stocked.map(flattenStock).filter((i) => i.quantity.lte(i.reorderLevel));

  const lowStock = inventory.sort((a, b) => Number(a.quantity) / (Number(a.reorderLevel) || 1) - Number(b.quantity) / (Number(b.reorderLevel) || 1));

  const firstName = session.user.name.split(" ")[0];
  const s = report.sales;

  return (
    <div>
      <PageHeader
        eyebrow={fmt.date(new Date())}
        title={t("Good to see you, {name}", { name: firstName })}
        description={t("Here's how today's service is going.")}
        actions={
          can(session.user.role, "pos") ? (
            <ButtonLink href="/pos" variant="accent" icon={ShoppingBag}>
              {t("New sale")}
            </ButtonLink>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          emphasis
          label={t("Net sales today")}
          value={fmt.money(s.netSales)}
          icon={CircleDollarSign}
          sub={t("Excludes {tax} tax and {tips} tips", { tax: fmt.money(s.tax), tips: fmt.money(s.tips) })}
        />
        <Stat label={t("Orders")} value={String(s.orderCount)} icon={Receipt} sub={t("Average ticket {amount}", { amount: fmt.money(s.avgTicket) })} />
        {report.profit ? (
          <Stat
            label={t("Gross profit")}
            value={fmt.money(report.profit.grossProfit)}
            icon={TrendingUp}
            sub={t("{pct} margin after COGS", { pct: fmt.percent(report.profit.grossMargin) })}
          />
        ) : (
          <Stat label={t("Discounts given")} value={fmt.money(s.discounts)} icon={TrendingUp} />
        )}
        <Stat
          label={t("In the kitchen")}
          value={String(kitchenQueue)}
          icon={ChefHat}
          sub={
            report.voids.count ? (
              <span className="inline-flex items-center gap-1">
                <Ban className="size-3" aria-hidden /> {t("{n} voided today", { n: report.voids.count })}
              </span>
            ) : (
              t("Tickets new or preparing")
            )
          }
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader
            title={t("Sales by hour")}
            description={t("Net sales today, {tz}", { tz: settings.timezone })}
            action={
              can(session.user.role, "reports:today") ? (
                <Link href="/reports" className="text-[13px] font-medium text-ember-600 hover:underline">
                  {t("Reports")}
                </Link>
              ) : null
            }
          />
          <SalesChart data={report.series} showProfit={false} height={240} firstColumn="Hour" />
        </Card>

        <Card>
          <CardHeader
            title={t("Low stock")}
            description={lowStock.length ? t("{n} item(s) at or below reorder level", { n: lowStock.length }) : undefined}
            action={
              <Link href="/inventory?filter=low" className="text-[13px] font-medium text-ember-600 hover:underline">
                {t("Inventory")}
              </Link>
            }
          />
          {lowStock.length === 0 ? (
            <p className="rounded-lg bg-good-bg px-3 py-2.5 text-sm text-good">
              {t("Everything is above its reorder level.")}
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {lowStock.slice(0, 7).map((item) => {
                const out = Number(item.quantity) <= 0;
                return (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="flex items-center gap-2 truncate">
                      <AlertTriangle className={out ? "size-3.5 text-bad" : "size-3.5 text-warn"} aria-hidden />
                      {item.name}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="num text-[13px] text-muted">
                        {fmt.number(Number(item.quantity), 2)} / {fmt.number(Number(item.reorderLevel), 2)} {item.unit}
                      </span>
                      <Badge tone={out ? "bad" : "warn"}>{out ? t("Out") : t("Low")}</Badge>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {expiring.length ? (
            <div className="mt-3 border-t border-line pt-3">
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[13px] font-semibold">{t("Expiring soon")}</p>
                <Link href="/inventory/expiry" className="text-[13px] font-medium text-ember-600 hover:underline">
                  {t("Expiry")}
                </Link>
              </div>
              <ul className="space-y-1 text-sm">
                {expiring.slice(0, 4).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3">
                    <span className="truncate">{r.itemName}</span>
                    <span className="flex items-center gap-2">
                      <span className="num text-[13px] text-muted">
                        {fmt.number(r.left, 2)} {r.unit}
                      </span>
                      <Badge tone={r.status === "expired" ? "bad" : "warn"}>
                        {r.daysLeft < 0 ? t("Expired") : r.daysLeft === 0 ? t("Today") : t("{n}d", { n: r.daysLeft })}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      </div>

      <Card className="mt-4" padded={false}>
        <div className="flex items-center justify-between px-5 pt-5">
          <h2 className="text-[15px] font-semibold tracking-tight">{t("Recent orders")}</h2>
          {can(session.user.role, "orders:view") ? (
            <Link href="/orders" className="inline-flex items-center gap-1 text-[13px] font-medium text-ember-600 hover:underline">
              {t("All orders")} <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>
        {recentOrders.length === 0 ? (
          <p className="px-5 pb-5 pt-3 text-sm text-muted">{t("No orders yet. Your first sale will appear here.")}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {recentOrders.map((o) => (
              <li key={o.id}>
                <Link href={`/orders/${o.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-paper/70">
                  <div className="flex items-center gap-3">
                    <span className="num w-14 font-medium">#{o.orderNumber}</span>
                    <span className="text-muted">
                      {fmt.time(o.createdAt)} · {o.createdBy?.name ?? t("Online")} · {t(enumLabel(o.orderType))}
                      {o.tableNumber ? ` · ${t("Table {n}", { n: o.tableNumber })}` : ""}
                    </span>
                  </div>
                  <span className="flex items-center gap-2">
                    {o.status === "VOIDED" ? <Badge tone="bad">{t("Voided")}</Badge> : null}
                    <span className={`num font-medium ${o.status === "VOIDED" ? "text-faint line-through" : ""}`}>
                      {fmt.money(Number(o.total))}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
