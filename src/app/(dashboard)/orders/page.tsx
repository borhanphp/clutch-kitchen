import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ReceiptText, Search } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { isYmd, resolveRange } from "@/lib/dates";
import { enumLabel, makeFormatter } from "@/lib/format";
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
} from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";
import { branchView, isMultiBranch } from "@/lib/branch";
import { orderRef, parseOrderRef } from "@/lib/order-ref";

export const generateMetadata = titled("Orders");
const PAGE_SIZE = 25;

type SP = { q?: string; status?: string; from?: string; to?: string; staff?: string; customer?: string; page?: string; branch?: string; source?: string };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireCapability("orders:view");
  const sp = await searchParams;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();
  const page = Math.max(Number(sp.page) || 1, 1);

  const [view, multi] = await Promise.all([branchView(sp.branch), isMultiBranch()]);
  const where: Prisma.OrderWhereInput = { ...view.where };
  const ref = parseOrderRef(sp.q);
  if (ref) {
    where.orderNumber = ref.orderNumber;
    // DHN-1091 finds order 1091 of the Dhanmondi branch, whichever branch is being viewed.
    if (ref.code) {
      const b = view.branches.find((x) => x.code === ref.code);
      where.branchId = b?.id ?? "-";
    }
  }
  if (sp.source === "POS" || sp.source === "STOREFRONT") where.source = sp.source;
  if (sp.status === "OPEN" || sp.status === "COMPLETED" || sp.status === "VOIDED") where.status = sp.status;
  if (sp.staff) where.createdById = sp.staff;
  const customer = sp.customer
    ? await prisma.customer.findUnique({ where: { id: sp.customer }, select: { id: true, name: true, phone: true } })
    : null;
  if (sp.customer) where.customerId = sp.customer;
  if (isYmd(sp.from) || isYmd(sp.to)) {
    const from = isYmd(sp.from) ? sp.from : "2000-01-01";
    const to = isYmd(sp.to) ? sp.to : "2999-12-31";
    try {
      const r = resolveRange("custom", from <= to ? from : to, from <= to ? to : from, settings.timezone);
      where.createdAt = { gte: r.start, lte: r.end };
    } catch {
      // Ranges beyond the report cap fall back to an open-ended filter.
      where.createdAt = {};
    }
  }

  const [orders, total, staff] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        createdBy: { select: { name: true } },
        customer: { select: { name: true, phone: true } },
        payments: { select: { method: true } },
        branch: { select: { code: true, name: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.order.count({ where }),
    prisma.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const qs = (p: number) => {
    const params = new URLSearchParams(
      Object.entries({ ...sp, page: String(p) }).filter(([, v]) => v) as [string, string][],
    );
    return `/orders?${params}`;
  };

  return (
    <div>
      <PageHeader title={t("Orders")} description={t("Every sale, with receipts, payments and voids.")} />
      {sp.customer ? (
        <p className="mb-3 flex items-center gap-2 text-sm">
          <span className="text-muted">{t("Orders for")}</span>
          <Link href={`/customers/${sp.customer}`} className="font-medium hover:underline">
            {customer ? (customer.name ?? customer.phone) : t("(deleted customer)")}
          </Link>
          <Link href="/orders" className="text-[12.5px] text-muted hover:text-ink">
            ✕ {t("Show all")}
          </Link>
        </p>
      ) : null}

      <form className="mb-4 grid gap-2 rounded-card border border-line bg-surface p-3 sm:grid-cols-2 lg:grid-cols-[1fr_repeat(5,minmax(0,150px))_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input name="q" defaultValue={sp.q} placeholder={t("Order number")} className="pl-9" aria-label={t("Order number")} />
        </div>
        {view.canAll ? (
          <Select name="branch" defaultValue={view.selected} aria-label={t("Branch")}>
            <option value="all">{t("All branches")}</option>
            {view.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        ) : null}
        <Select name="status" defaultValue={sp.status ?? ""} aria-label={t("Status")}>
          <option value="">{t("All statuses")}</option>
          <option value="OPEN">{t("Open tab")}</option>
          <option value="COMPLETED">{t("Completed")}</option>
          <option value="VOIDED">{t("Voided")}</option>
        </Select>
        <Input type="date" name="from" defaultValue={sp.from} aria-label={t("From date")} />
        <Input type="date" name="to" defaultValue={sp.to} aria-label={t("To date")} />
        <Select name="staff" defaultValue={sp.staff ?? ""} aria-label={t("Staff member")}>
          <option value="">{t("All staff")}</option>
          {staff.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </Select>
        <div className="flex gap-2">
          <Button type="submit">{t("Filter")}</Button>
          <Link href="/orders" className="self-center text-[13px] text-muted hover:text-ink">
            {t("Reset")}
          </Link>
        </div>
      </form>

      {orders.length === 0 ? (
        <EmptyState icon={ReceiptText} title={t("No orders found")} description={t("Try widening the filters.")} />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Order")}</th>
              <th className={th}>{t("Time")}</th>
              <th className={th}>{t("Type")}</th>
              <th className={th}>{t("Staff")}</th>
              <th className={th}>{t("Payment")}</th>
              <th className={th}>{t("Status")}</th>
              <th className={`${th} text-right`}>{t("Total")}</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} className={tbodyRow}>
                <td className={td}>
                  <Link href={`/orders/${o.id}`} className="num font-medium text-ink hover:text-ember-600">
                    {orderRef(o.orderNumber, multi ? o.branch.code : null)}
                  </Link>
                  {o.source === "STOREFRONT" ? <Badge tone="info" className="ml-2">{t("Online")}</Badge> : null}
                  <span className="ml-2 text-[12px] text-faint">{t(o._count.items === 1 ? "{n} line" : "{n} lines", { n: o._count.items })}</span>
                </td>
                <td className={`${td} text-muted`}>{fmt.dateTime(o.createdAt)}</td>
                <td className={td}>
                  {t(enumLabel(o.orderType))}
                  {o.tableNumber ? <span className="text-muted"> · {t("Table {n}", { n: o.tableNumber })}</span> : null}
                  {o.customer ? <span className="text-muted"> · {o.customer.name ?? o.customer.phone}</span> : null}
                </td>
                <td className={td}>{o.createdBy?.name ?? t("Online")}</td>
                <td className={`${td} text-muted`}>
                  {[...new Set(o.payments.map((p) => t(enumLabel(p.method))))].join(" + ") || "—"}
                </td>
                <td className={td}>
                  {o.status === "VOIDED" ? (
                    <Badge tone="bad">{t("Voided")}</Badge>
                  ) : o.status === "OPEN" ? (
                    <Badge tone="warn">{t("Open tab")}</Badge>
                  ) : Number(o.refunded) >= Number(o.total) ? (
                    <Badge tone="bad">{t("Refunded")}</Badge>
                  ) : Number(o.refunded) > 0 ? (
                    <Badge tone="warn">{t("Part refunded")}</Badge>
                  ) : (
                    <Badge tone="good">{t("Paid")}</Badge>
                  )}
                </td>
                <td className={`${td} num text-right font-medium ${o.status === "VOIDED" ? "text-faint line-through" : ""}`}>
                  {fmt.money(Number(o.total))}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={page} pageCount={Math.ceil(total / PAGE_SIZE)} total={total} hrefFor={qs} noun={t("orders")} t={t} />
    </div>
  );
}
