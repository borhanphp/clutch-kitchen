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
import { branchView } from "@/lib/branch";
import { getSettings } from "@/lib/settings";
import { resolveRange } from "@/lib/dates";
import { getReport } from "@/lib/reports";
import { getExpiryList } from "@/lib/expiry";
import { makeFormatter, enumLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { Badge, ButtonLink, Card, CardHeader, PageHeader, Stat } from "@/components/ui";
import { SalesChart } from "@/components/sales-chart";
import { BranchFilter } from "@/components/branch-filter";
import { getT, titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Dashboard");

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const session = await requireSession();
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();
  const full = can(session.user.role, "reports:full");

  const range = resolveRange("today", null, null, settings.timezone);
  // The branch being worked in by default; anyone who may see several branches can pick one or "All branches".
  const view = await branchView((await searchParams).branch);
  const branchIds = view.selected === "all" ? view.branches.map((b) => b.id) : [view.selected];
  const branchName = new Map(view.branches.map((b) => [b.id, b.name]));
  // With several branches in view, every row says which branch it is from.
  const showBranch = branchIds.length > 1;
  const [report, stocked, recentOrders, kitchenQueue, expiring] = await Promise.all([
    getReport(range, settings.timezone, { includeProfit: full, where: view.where }),
    prisma.inventoryItem.findMany({
      where: { archived: false },
      select: {
        id: true,
        name: true,
        reorderLevel: true,
        unit: true,
        stock: { where: { branchId: { in: branchIds } }, select: { branchId: true, quantity: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.order.findMany({
      where: view.where,
      take: showBranch ? 8 : 6,
      orderBy: { createdAt: "desc" },
      include: { createdBy: { select: { name: true } }, branch: { select: { name: true } } },
    }),
    prisma.order.count({
      where: {
        ...view.where,
        status: { in: ["COMPLETED", "OPEN"] },
        kitchenStatus: { in: ["NEW", "PREPARING"] },
        OR: [{ source: "POS" }, { acceptedAt: { not: null } }],
      },
    }),
    Promise.all(
      branchIds.map(async (id) =>
        (await getExpiryList(settings, { withinDays: settings.expiryWarnDays, branchId: id })).map((r) => ({ ...r, branchId: id })),
      ),
    ).then((lists) => lists.flat().sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || a.itemName.localeCompare(b.itemName))),
  ]);
  // Items at or below their reorder level, per branch: one branch can run low while another is full.
  // A branch without a stock row for an item holds none of it.
  const lowStock = stocked
    .flatMap((item) =>
      branchIds.map((id) => ({
        key: `${item.id}:${id}`,
        name: item.name,
        unit: item.unit,
        branchId: id,
        reorderLevel: item.reorderLevel,
        quantity: item.stock.find((r) => r.branchId === id)?.quantity ?? null,
      })),
    )
    .map((r) => ({ ...r, quantity: Number(r.quantity ?? 0), reorderLevel: Number(r.reorderLevel) }))
    .filter((r) => r.quantity <= r.reorderLevel)
    .sort((a, b) => a.quantity / (a.reorderLevel || 1) - b.quantity / (b.reorderLevel || 1));

  const firstName = session.user.name.split(" ")[0];
  // Restaurants set up with the owner's own name as theirs: ask for the real one.
  const namedAfterOwner =
    can(session.user.role, "settings") && settings.restaurantName.trim().toLowerCase() === session.user.name.trim().toLowerCase();
  const s = report.sales;

  return (
    <div>
      <PageHeader
        eyebrow={fmt.date(new Date())}
        title={t("Good to see you, {name}", { name: firstName })}
        description={t("Here's how today's service is going.")}
        actions={
          <>
            {view.canAll ? <BranchFilter branches={view.branches} selected={view.selected} /> : null}
            {can(session.user.role, "pos") ? (
              <ButtonLink href="/pos" variant="accent" icon={ShoppingBag}>
                {t("New sale")}
              </ButtonLink>
            ) : null}
          </>
        }
      />

      {namedAfterOwner ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-card border border-warn/30 bg-warn-bg px-4 py-3 text-[13.5px] text-warn">
          <p className="min-w-0 flex-1">
            {t("Your restaurant is called “{name}”, the same as your own name. Receipts and purchase orders show this name.", {
              name: settings.restaurantName,
            })}
          </p>
          <ButtonLink href="/settings" size="sm" variant="secondary">
            {t("Set the restaurant's name")}
          </ButtonLink>
        </div>
      ) : null}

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
            description={lowStock.length ? t(lowStock.length === 1 ? "{n} item at or below reorder level" : "{n} items at or below reorder level", { n: lowStock.length }) : undefined}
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
                const out = item.quantity <= 0;
                return (
                  <li key={item.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <AlertTriangle className={out ? "size-3.5 shrink-0 text-bad" : "size-3.5 shrink-0 text-warn"} aria-hidden />
                      <span className="truncate">
                        {item.name}
                        {showBranch ? <span className="text-muted"> · {branchName.get(item.branchId)}</span> : null}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="num text-[13px] text-muted">
                        {fmt.number(item.quantity, 2)} / {fmt.number(item.reorderLevel, 2)} {item.unit}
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
                    <span className="truncate">
                      {r.itemName}
                      {showBranch ? <span className="text-muted"> · {branchName.get(r.branchId)}</span> : null}
                    </span>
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
                      {fmt.time(o.createdAt)}
                      {showBranch ? ` · ${o.branch.name}` : ""} · {o.createdBy?.name ?? t("Online")} · {t(enumLabel(o.orderType))}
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
