import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { cn, makeFormatter } from "@/lib/format";
import { ButtonLink, Card, PageHeader, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";
import { round2 } from "@/lib/pricing";
import { round4 } from "@/lib/stock-math";
import { PoStatusBadge } from "../status-badge";
import { OrderActions } from "./order-actions";

export const generateMetadata = titled("Purchase order");

export const dynamic = "force-dynamic";

/** wa.me wants the full international number, digits only. Local numbers get the country code when we can tell it. */
function whatsappNumber(phone: string | null | undefined, currency: string) {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0") && currency === "BDT") digits = `88${digits}`;
  else if (digits.startsWith("0")) return null;
  return digits.length >= 8 ? digits : null;
}

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability("inventory:view");
  const { id } = await params;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();

  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: { select: { id: true, name: true, phone: true, email: true, contactName: true } },
      createdBy: { select: { name: true } },
      lines: { include: { inventoryItem: { select: { name: true, unit: true } } } },
      purchase: { include: { movements: { select: { inventoryItemId: true, quantity: true, unitCost: true } } } },
    },
  });
  if (!po) notFound();

  const canEdit = can(session.user.role, "inventory:edit");
  const open = po.status === "DRAFT" || po.status === "SENT";
  const lines = [...po.lines].sort((a, b) => a.inventoryItem.name.localeCompare(b.inventoryItem.name));
  const received = new Map<string, { quantity: number; cost: number }>();
  for (const m of po.purchase?.movements ?? []) {
    const r = received.get(m.inventoryItemId) ?? { quantity: 0, cost: 0 };
    r.quantity = round4(r.quantity + Number(m.quantity));
    r.cost = Number(m.unitCost);
    received.set(m.inventoryItemId, r);
  }
  // Things that came in that were not on the order.
  const extras = po.purchase
    ? await prisma.inventoryItem.findMany({
        where: { id: { in: [...received.keys()].filter((k) => !po.lines.some((l) => l.inventoryItemId === k)) } },
        select: { id: true, name: true, unit: true },
      })
    : [];
  const [stock, suppliers] =
    canEdit && open
      ? await Promise.all([
          prisma.inventoryItem
            .findMany({
              where: { archived: false, isPrep: false },
              orderBy: { name: "asc" },
              select: { id: true, name: true, unit: true, supplierId: true, ...withStock(await currentBranchId()) },
            })
            .then((rows) => rows.map(flattenStock)),
          prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
        ])
      : [[], []];
  const estimate = round2(lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost), 0));
  const expected = po.expectedAt ? fmt.calendarDate(po.expectedAt.toISOString()) : null;

  // Plain text for the supplier: names and quantities, no prices.
  const message = [
    t("Purchase order #{n} from {name}", { n: po.number, name: settings.restaurantName }),
    expected ? t("Please deliver by {date}", { date: expected }) : null,
    "",
    ...lines.map((l) => `• ${l.inventoryItem.name}: ${fmt.number(Number(l.quantity), 3)} ${l.inventoryItem.unit}`),
    po.note ? `\n${t("Note")}: ${po.note}` : null,
    settings.phone ? `\n${settings.restaurantName} · ${settings.phone}` : null,
  ]
    .filter((x) => x !== null)
    .join("\n");

  return (
    <div className="max-w-5xl">
      <ButtonLink href="/purchases/orders" variant="ghost" size="sm" icon={ArrowLeft} className="no-print -ml-2 mb-3">
        {t("Purchase orders")}
      </ButtonLink>
      <PageHeader
        eyebrow={settings.restaurantName}
        title={t("Purchase order #{n}", { n: po.number })}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <PoStatusBadge status={po.status} />
            <span>
              {t("by {name}", { name: po.createdBy.name })} · {fmt.dateTime(po.createdAt)}
            </span>
          </span>
        }
        actions={
          <div className="no-print flex flex-wrap gap-2">
            <OrderActions
              id={po.id}
              status={po.status}
              canEdit={canEdit}
              message={message}
              whatsapp={whatsappNumber(po.supplier?.phone, settings.currency)}
              email={po.supplier?.email ?? null}
              subject={t("Purchase order #{n} from {name}", { n: po.number, name: settings.restaurantName })}
              editing={{
                supplierId: po.supplierId ?? "",
                note: po.note ?? "",
                expectedAt: po.expectedAt ? po.expectedAt.toISOString().slice(0, 10) : "",
                lines: lines.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: Number(l.quantity), unitCost: Number(l.unitCost) })),
              }}
              stock={stock.map((s) => ({ ...s, unitCost: Number(s.unitCost), quantity: Number(s.quantity) }))}
              suppliers={suppliers}
            />
          </div>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card>
          <p className="text-[12px] font-medium uppercase tracking-wide text-muted">{t("Supplier")}</p>
          <p className="mt-1 font-medium">{po.supplier?.name ?? t("No supplier")}</p>
          {po.supplier ? (
            <p className="text-[13px] text-muted">
              {[po.supplier.contactName, po.supplier.phone, po.supplier.email].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </Card>
        <Card>
          <p className="text-[12px] font-medium uppercase tracking-wide text-muted">{t("Deliver by")}</p>
          <p className="mt-1 font-medium">{expected ?? "—"}</p>
          {po.sentAt ? <p className="text-[13px] text-muted">{t("Sent {time}", { time: fmt.dateTime(po.sentAt) })}</p> : null}
        </Card>
        <Card>
          <p className="text-[12px] font-medium uppercase tracking-wide text-muted">{po.purchase ? t("Delivered") : t("Estimated total")}</p>
          <p className="num mt-1 text-lg font-semibold">{fmt.money(po.purchase ? Number(po.purchase.total) : estimate)}</p>
          {po.purchase ? (
            <p className="text-[13px] text-muted">
              {t("Received {time}", { time: fmt.dateTime(po.purchase.receivedAt) })}
              {po.purchase.reference ? ` · ${po.purchase.reference}` : ""}
            </p>
          ) : po.cancelledAt ? (
            <p className="text-[13px] text-bad">{t("Cancelled {time}", { time: fmt.dateTime(po.cancelledAt) })}</p>
          ) : null}
        </Card>
      </div>

      {po.note ? (
        <p className="mb-4 rounded-card border border-line bg-surface px-4 py-3 text-sm">
          <span className="text-muted">{t("Note")}: </span>
          {po.note}
        </p>
      ) : null}

      <TableWrap>
        <thead>
          <tr className={theadRow}>
            <th className={th}>{t("Item")}</th>
            <th className={`${th} text-right`}>{t("Ordered")}</th>
            {po.purchase ? <th className={`${th} text-right`}>{t("Received")}</th> : null}
            <th className={`${th} text-right`}>{t("Unit cost")}</th>
            <th className={`${th} text-right`}>{t("Line total")}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const ordered = Number(l.quantity);
            const got = received.get(l.inventoryItemId);
            const diff = po.purchase ? round4((got?.quantity ?? 0) - ordered) : 0;
            const cost = got ? got.cost : Number(l.unitCost);
            return (
              <tr key={l.id} className={tbodyRow}>
                <td className={`${td} font-medium`}>{l.inventoryItem.name}</td>
                <td className={`${td} num text-right`}>
                  {fmt.number(ordered, 3)} {l.inventoryItem.unit}
                </td>
                {po.purchase ? (
                  <td className={cn(td, "num text-right", diff < 0 ? "text-bad" : diff > 0 ? "text-warn" : "")}>
                    {fmt.number(got?.quantity ?? 0, 3)} {l.inventoryItem.unit}
                    {diff !== 0 ? <span className="block text-[12px]">{`${diff > 0 ? "+" : ""}${fmt.number(diff, 3)}`}</span> : null}
                  </td>
                ) : null}
                <td className={`${td} num text-right text-muted`}>{fmt.money(cost)}</td>
                <td className={`${td} num text-right`}>{fmt.money((got ? got.quantity : ordered) * cost)}</td>
              </tr>
            );
          })}
          {extras.map((x) => {
            const got = received.get(x.id)!;
            return (
              <tr key={x.id} className={tbodyRow}>
                <td className={`${td} font-medium`}>
                  {x.name} <span className="text-[12px] font-normal text-warn">{t("not on the order")}</span>
                </td>
                <td className={`${td} num text-right text-faint`}>—</td>
                <td className={`${td} num text-right text-warn`}>
                  {fmt.number(got.quantity, 3)} {x.unit}
                </td>
                <td className={`${td} num text-right text-muted`}>{fmt.money(got.cost)}</td>
                <td className={`${td} num text-right`}>{fmt.money(got.quantity * got.cost)}</td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>

      {po.purchase ? (
        <p className="no-print mt-3 text-[13px] text-muted">
          <Link href="/purchases" className="hover:underline">
            {t("See it under Deliveries")} →
          </Link>
        </p>
      ) : null}
      {open && canEdit ? (
        <p className="no-print mt-3 text-[12.5px] text-muted">
          {t("When the goods arrive, use Receive delivery: you can change quantities and prices to match the invoice.")}
        </p>
      ) : null}
    </div>
  );
}
