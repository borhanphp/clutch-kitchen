import Link from "next/link";
import { Search, Users } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentOrgId } from "@/lib/tenant";
import { getSettings } from "@/lib/settings";
import { makeFormatter } from "@/lib/format";
import { Button, EmptyState, Input, PageHeader, Pagination, Select, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";
import { phoneKey } from "@/lib/customers";

export const generateMetadata = titled("Customers");

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const SORTS = ["recent", "visits", "spent", "name"] as const;
type Sort = (typeof SORTS)[number];

type Row = { id: string; name: string | null; phone: string; createdAt: Date; visits: bigint; spent: string | null; lastVisit: Date | null };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; sort?: string; page?: string }> }) {
  await requireCapability("orders:view");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const sort: Sort = SORTS.includes(sp.sort as Sort) ? (sp.sort as Sort) : "recent";
  const page = Math.max(Number(sp.page) || 1, 1);
  const fmt = makeFormatter(await getSettings());
  const t = await getT();

  const digits = q.replace(/\D/g, "");
  const where: Prisma.CustomerWhereInput = !q
    ? {}
    : digits.length >= 3 && digits.length >= q.replace(/[\s+()-]/g, "").length
      ? { phoneKey: { contains: phoneKey(digits) } }
      : { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] };
  const total = await prisma.customer.count({ where });
  const ids = (await prisma.customer.findMany({ where, select: { id: true } })).map((c) => c.id);

  // Sorting by visits or spend needs the order totals, so it is done in SQL over the matching ids.
  const order =
    sort === "visits"
      ? `"visits" DESC, "lastVisit" DESC NULLS LAST`
      : sort === "spent"
        ? `"spent" DESC NULLS LAST`
        : sort === "name"
          ? `COALESCE(c."name", c."phone") ASC`
          : `"lastVisit" DESC NULLS LAST, c."createdAt" DESC`;
  const rows = ids.length
    ? await prisma.$queryRawUnsafe<Row[]>(
        `SELECT c."id", c."name", c."phone", c."createdAt",
                COUNT(o."id") AS "visits", SUM(o."total" - o."refunded")::text AS "spent", MAX(o."paidAt") AS "lastVisit"
           FROM "Customer" c
           LEFT JOIN "Order" o ON o."customerId" = c."id" AND o."status" = 'COMPLETED'
          WHERE c."id" = ANY($1::text[]) AND c."organizationId" = $2
          GROUP BY c."id"
          ORDER BY ${order}
          LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
        ids,
        // Raw SQL skips the tenant filter; the ids are already this organization's, and this makes sure.
        await currentOrgId(),
      )
    : [];

  const href = (p: number) => `/customers?${new URLSearchParams({ ...(q ? { q } : {}), ...(sort !== "recent" ? { sort } : {}), page: String(p) })}`;

  return (
    <div>
      <PageHeader title={t("Customers")} description={t("Guests saved at the till, with what they order and how often they come back.")} />

      <form className="mb-4 flex flex-col gap-2 sm:flex-row" action="/customers">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input name="q" defaultValue={q} placeholder={t("Phone or name")} aria-label={t("Phone or name")} className="pl-9" />
        </div>
        <Select name="sort" defaultValue={sort} aria-label={t("Sort by")} className="sm:w-48">
          <option value="recent">{t("Last visit")}</option>
          <option value="visits">{t("Most visits")}</option>
          <option value="spent">{t("Most spent")}</option>
          <option value="name">{t("Name")}</option>
        </Select>
        <Button type="submit" variant="secondary">
          {t("Search")}
        </Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title={q ? t("No customer found.") : t("No customers yet")}
          description={t("Add a customer to an order at the point of sale to start building their history.")}
        />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Customer")}</th>
              <th className={th}>{t("Phone")}</th>
              <th className={`${th} text-right`}>{t("Visits")}</th>
              <th className={`${th} text-right`}>{t("Spent")}</th>
              <th className={th}>{t("Last visit")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={tbodyRow}>
                <td className={td}>
                  <Link href={`/customers/${r.id}`} className="font-medium hover:underline">
                    {r.name ?? <span className="text-muted">{t("(no name)")}</span>}
                  </Link>
                </td>
                <td className={`${td} num text-muted`}>{r.phone}</td>
                <td className={`${td} num text-right`}>{Number(r.visits)}</td>
                <td className={`${td} num text-right`}>{fmt.money(Number(r.spent ?? 0))}</td>
                <td className={`${td} text-muted`}>{r.lastVisit ? fmt.date(r.lastVisit) : <span className="text-faint">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={page} pageCount={Math.ceil(total / PAGE_SIZE)} total={total} hrefFor={href} noun={t("customers")} t={t} />
    </div>
  );
}
