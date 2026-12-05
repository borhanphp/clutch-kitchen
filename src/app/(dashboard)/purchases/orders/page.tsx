import Link from "next/link";
import { ArrowLeft, FilePlus2, FileText } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { makeFormatter } from "@/lib/format";
import { ButtonLink, EmptyState, PageHeader, Segmented, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";
import { round2 } from "@/lib/pricing";
import { PoStatusBadge } from "./status-badge";

export const generateMetadata = titled("Purchase orders");

export const dynamic = "force-dynamic";

const FILTERS = ["open", "received", "cancelled", "all"] as const;
type Filter = (typeof FILTERS)[number];

export default async function PurchaseOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const session = await requireCapability("inventory:view");
  const sp = await searchParams;
  const filter: Filter = FILTERS.includes(sp.status as Filter) ? (sp.status as Filter) : "open";
  const fmt = makeFormatter(await getSettings());
  const t = await getT();

  const where: Prisma.PurchaseOrderWhereInput =
    filter === "open"
      ? { status: { in: ["DRAFT", "SENT"] } }
      : filter === "received"
        ? { status: "RECEIVED" }
        : filter === "cancelled"
          ? { status: "CANCELLED" }
          : {};
  const orders = await prisma.purchaseOrder.findMany({
    where,
    take: 100,
    orderBy: { createdAt: "desc" },
    include: {
      supplier: { select: { name: true } },
      lines: { select: { quantity: true, unitCost: true, inventoryItem: { select: { name: true } } } },
      purchase: { select: { total: true } },
    },
  });

  return (
    <div>
      <ButtonLink href="/purchases" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Deliveries")}
      </ButtonLink>
      <PageHeader
        title={t("Purchase orders")}
        description={t("What you have asked suppliers for. Receiving an order adds its stock as a delivery.")}
        actions={
          can(session.user.role, "inventory:edit") ? (
            <ButtonLink href="/purchases/orders/new" variant="primary" icon={FilePlus2}>
              {t("New order")}
            </ButtonLink>
          ) : null
        }
      />

      <div className="mb-4">
        <Segmented
          active={filter}
          items={[
            { id: "open", label: t("Open"), href: "/purchases/orders" },
            { id: "received", label: t("Received"), href: "/purchases/orders?status=received" },
            { id: "cancelled", label: t("Cancelled"), href: "/purchases/orders?status=cancelled" },
            { id: "all", label: t("All"), href: "/purchases/orders?status=all" },
          ]}
        />
      </div>

      {orders.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={filter === "open" ? t("No open orders") : t("No orders here")}
          description={t("Start an order from your low stock and send it to the supplier.")}
        />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Order")}</th>
              <th className={th}>{t("Supplier")}</th>
              <th className={th}>{t("Status")}</th>
              <th className={th}>{t("Items")}</th>
              <th className={th}>{t("Deliver by")}</th>
              <th className={`${th} text-right`}>{t("Total")}</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => {
              const estimate = round2(o.lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost), 0));
              return (
                <tr key={o.id} className={tbodyRow}>
                  <td className={td}>
                    <Link href={`/purchases/orders/${o.id}`} className="num font-medium hover:underline">
                      #{o.number}
                    </Link>
                    <p className="text-[12px] text-muted">{fmt.dateTime(o.createdAt)}</p>
                  </td>
                  <td className={td}>{o.supplier?.name ?? <span className="text-faint">—</span>}</td>
                  <td className={td}>
                    <PoStatusBadge status={o.status} />
                  </td>
                  <td className={`${td} text-[13px]`}>
                    {o.lines
                      .slice(0, 3)
                      .map((l) => l.inventoryItem.name)
                      .join(", ")}
                    {o.lines.length > 3 ? <span className="text-muted"> {t("+{n} more", { n: o.lines.length - 3 })}</span> : null}
                  </td>
                  <td className={`${td} text-muted`}>
                    {o.expectedAt ? fmt.calendarDate(o.expectedAt.toISOString()) : <span className="text-faint">—</span>}
                  </td>
                  <td className={`${td} num text-right font-medium`}>
                    {fmt.money(o.purchase ? Number(o.purchase.total) : estimate)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}
