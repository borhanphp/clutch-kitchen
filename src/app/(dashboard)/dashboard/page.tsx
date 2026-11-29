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
import { getSettings } from "@/lib/settings";
import { resolveRange } from "@/lib/dates";
import { getReport } from "@/lib/reports";
import { makeFormatter, enumLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { Badge, ButtonLink, Card, CardHeader, PageHeader, Stat } from "@/components/ui";
import { SalesChart } from "@/components/sales-chart";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const session = await requireSession();
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const full = can(session.user.role, "reports:full");

  const range = resolveRange("today", null, null, settings.timezone);
  const [report, inventory, recentOrders, kitchenQueue] = await Promise.all([
    getReport(range, settings.timezone, { includeProfit: full }),
    prisma.inventoryItem.findMany({
      where: { archived: false },
      select: { id: true, name: true, quantity: true, reorderLevel: true, unit: true },
      orderBy: { name: "asc" },
    }),
    prisma.order.findMany({
      take: 6,
      orderBy: { createdAt: "desc" },
      include: { createdBy: { select: { name: true } } },
    }),
    prisma.order.count({
      where: { status: "COMPLETED", kitchenStatus: { in: ["NEW", "PREPARING"] } },
    }),
  ]);

  const lowStock = inventory
    .filter((i) => Number(i.quantity) <= Number(i.reorderLevel))
    .sort((a, b) => Number(a.quantity) / (Number(a.reorderLevel) || 1) - Number(b.quantity) / (Number(b.reorderLevel) || 1));

  const firstName = session.user.name.split(" ")[0];
  const s = report.sales;

  return (
    <div>
      <PageHeader
        eyebrow={fmt.date(new Date())}
        title={`Good to see you, ${firstName}`}
        description="Here's how today's service is going."
        actions={
          can(session.user.role, "pos") ? (
            <ButtonLink href="/pos" variant="accent" icon={ShoppingBag}>
              New sale
            </ButtonLink>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          emphasis
          label="Net sales today"
          value={fmt.money(s.netSales)}
          icon={CircleDollarSign}
          sub={`Excludes ${fmt.money(s.tax)} tax and ${fmt.money(s.tips)} tips`}
        />
        <Stat label="Orders" value={String(s.orderCount)} icon={Receipt} sub={`Average ticket ${fmt.money(s.avgTicket)}`} />
        {report.profit ? (
          <Stat
            label="Gross profit"
            value={fmt.money(report.profit.grossProfit)}
            icon={TrendingUp}
            sub={`${fmt.percent(report.profit.grossMargin)} margin after COGS`}
          />
        ) : (
          <Stat label="Discounts given" value={fmt.money(s.discounts)} icon={TrendingUp} />
        )}
        <Stat
          label="In the kitchen"
          value={String(kitchenQueue)}
          icon={ChefHat}
          sub={
            report.voids.count ? (
              <span className="inline-flex items-center gap-1">
                <Ban className="size-3" aria-hidden /> {report.voids.count} voided today
              </span>
            ) : (
              "Tickets new or preparing"
            )
          }
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader
            title="Sales by hour"
            description={`Net sales today, ${settings.timezone}`}
            action={
              can(session.user.role, "reports:today") ? (
                <Link href="/reports" className="text-[13px] font-medium text-ember-600 hover:underline">
                  Reports
                </Link>
              ) : null
            }
          />
          <SalesChart data={report.series} showProfit={false} height={240} firstColumn="Hour" />
        </Card>

        <Card>
          <CardHeader
            title="Low stock"
            description={lowStock.length ? `${lowStock.length} item(s) at or below reorder level` : undefined}
            action={
              <Link href="/inventory?filter=low" className="text-[13px] font-medium text-ember-600 hover:underline">
                Inventory
              </Link>
            }
          />
          {lowStock.length === 0 ? (
            <p className="rounded-lg bg-good-bg px-3 py-2.5 text-sm text-good">
              Everything is above its reorder level.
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
                      <Badge tone={out ? "bad" : "warn"}>{out ? "Out" : "Low"}</Badge>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-4" padded={false}>
        <div className="flex items-center justify-between px-5 pt-5">
          <h2 className="text-[15px] font-semibold tracking-tight">Recent orders</h2>
          {can(session.user.role, "orders:view") ? (
            <Link href="/orders" className="inline-flex items-center gap-1 text-[13px] font-medium text-ember-600 hover:underline">
              All orders <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>
        {recentOrders.length === 0 ? (
          <p className="px-5 pb-5 pt-3 text-sm text-muted">No orders yet. Your first sale will appear here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {recentOrders.map((o) => (
              <li key={o.id}>
                <Link href={`/orders/${o.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-paper/70">
                  <div className="flex items-center gap-3">
                    <span className="num w-14 font-medium">#{o.orderNumber}</span>
                    <span className="text-muted">
                      {fmt.time(o.createdAt)} · {o.createdBy.name} · {enumLabel(o.orderType)}
                      {o.tableNumber ? ` · Table ${o.tableNumber}` : ""}
                    </span>
                  </div>
                  <span className="flex items-center gap-2">
                    {o.status === "VOIDED" ? <Badge tone="bad">Voided</Badge> : null}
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
