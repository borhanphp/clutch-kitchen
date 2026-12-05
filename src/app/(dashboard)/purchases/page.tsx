import Link from "next/link";
import { ClipboardList, FileText, PackagePlus } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { can } from "@/lib/permissions";
import { makeFormatter } from "@/lib/format";
import {
  ButtonLink,
  EmptyState,
  PageHeader,
  Pagination,
  TableWrap,
  tbodyRow,
  td,
  th,
  theadRow,
} from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Deliveries");
const PAGE_SIZE = 25;

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const session = await requireCapability("inventory:view");
  const page = Math.max(Number((await searchParams).page) || 1, 1);
  const fmt = makeFormatter(await getSettings());
  const t = await getT();

  const [purchases, total] = await Promise.all([
    prisma.purchase.findMany({
      orderBy: { receivedAt: "desc" },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        supplier: { select: { name: true } },
        createdBy: { select: { name: true } },
        purchaseOrder: { select: { id: true, number: true } },
        movements: { select: { id: true, quantity: true, inventoryItem: { select: { name: true, unit: true } } } },
      },
    }),
    prisma.purchase.count(),
  ]);

  return (
    <div>
      <PageHeader
        title={t("Deliveries")}
        description={t("Stock received from suppliers. Receiving updates quantities and weighted average cost.")}
        actions={
          <>
            <ButtonLink href="/purchases/orders" icon={FileText}>
              {t("Purchase orders")}
            </ButtonLink>
            {can(session.user.role, "inventory:edit") ? (
              <ButtonLink href="/purchases/new" variant="primary" icon={PackagePlus}>
                {t("Receive delivery")}
              </ButtonLink>
            ) : null}
          </>
        }
      />
      {purchases.length === 0 ? (
        <EmptyState icon={ClipboardList} title={t("No deliveries yet")} description={t("Record supplier deliveries to keep stock and costs accurate.")} />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Received")}</th>
              <th className={th}>{t("Supplier")}</th>
              <th className={th}>{t("Reference")}</th>
              <th className={th}>{t("Items")}</th>
              <th className={th}>{t("By")}</th>
              <th className={`${th} text-right`}>{t("Total")}</th>
            </tr>
          </thead>
          <tbody>
            {purchases.map((p) => (
              <tr key={p.id} className={tbodyRow}>
                <td className={`${td} whitespace-nowrap text-muted`}>{fmt.dateTime(p.receivedAt)}</td>
                <td className={td}>{p.supplier?.name ?? <span className="text-faint">—</span>}</td>
                <td className={`${td} num`}>
                  {p.reference ?? (p.purchaseOrder ? null : <span className="text-faint">—</span>)}
                  {p.purchaseOrder ? (
                    <Link href={`/purchases/orders/${p.purchaseOrder.id}`} className="block text-[12px] text-muted hover:underline">
                      {t("Order #{n}", { n: p.purchaseOrder.number })}
                    </Link>
                  ) : null}
                </td>
                <td className={`${td} text-[13px]`}>
                  {p.movements
                    .slice(0, 3)
                    .map((m) => `${m.inventoryItem.name} ${fmt.number(Number(m.quantity), 3)}${m.inventoryItem.unit}`)
                    .join(", ")}
                  {p.movements.length > 3 ? <span className="text-muted"> {t("+{n} more", { n: p.movements.length - 3 })}</span> : null}
                  {p.note ? <p className="text-[12px] text-faint">{p.note}</p> : null}
                </td>
                <td className={td}>{p.createdBy.name}</td>
                <td className={`${td} num text-right font-medium`}>
                  {fmt.money(Number(p.total))}
                  {Number(p.amountDue) > 0 ? (
                    <span className="block text-[12px] font-normal text-warn">{t("{amount} on credit", { amount: fmt.money(Number(p.amountDue)) })}</span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={page} pageCount={Math.ceil(total / PAGE_SIZE)} total={total} hrefFor={(p) => `/purchases?page=${p}`} noun={t("deliveries")} t={t} />
    </div>
  );
}
