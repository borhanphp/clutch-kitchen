import Link from "next/link";
import { Wallet } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { cn, makeFormatter } from "@/lib/format";
import { Badge, EmptyState, PageHeader, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";
import { round2 } from "@/lib/pricing";
import { shiftTotals } from "@/lib/shifts";
import { branchView } from "@/lib/branch";
import { BranchFilter } from "@/components/branch-filter";

export const generateMetadata = titled("Shifts");

export const dynamic = "force-dynamic";

export default async function ShiftsPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const session = await requireCapability("pos");
  const sp = await searchParams;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();
  // Cashiers see their own drawers; managers see everyone's.
  const all = can(session.user.role, "reports:full");
  const view = await branchView(all ? sp.branch : "all");
  const where: Prisma.ShiftWhereInput = all ? { ...view.where } : { openedById: session.user.id };

  const shifts = await prisma.shift.findMany({
    where,
    take: 100,
    orderBy: [{ closedAt: { sort: "desc", nulls: "first" } }, { openedAt: "desc" }],
    include: { openedBy: { select: { name: true } }, closedBy: { select: { name: true } }, branch: { select: { name: true } } },
  });
  const ids = shifts.map((s) => s.id);
  const sales = ids.length
    ? await prisma.payment.groupBy({
        by: ["shiftId"],
        where: { shiftId: { in: ids }, order: { status: { not: "VOIDED" } } },
        _sum: { amount: true },
      })
    : [];
  const salesOf = new Map(sales.map((s) => [s.shiftId, round2(Number(s._sum.amount ?? 0))]));
  // Open shifts have no stored expected cash yet; work it out live (there are only ever a few).
  const live = new Map(
    await Promise.all(
      shifts
        .filter((s) => !s.closedAt)
        .map(async (s) => [s.id, (await shiftTotals(prisma, s.id, Number(s.openingCash))).expectedCash] as const),
    ),
  );

  return (
    <div>
      <PageHeader
        title={t("Shifts")}
        description={
          all
            ? t("Every cash drawer session: what it opened with, what it took and whether the count matched.")
            : t("Your cash drawer sessions.")
        }
        actions={all && view.canAll ? <BranchFilter branches={view.branches} selected={view.selected} /> : null}
      />

      {shifts.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title={t("No shifts yet")}
          description={t("Open a shift from the point of sale at the start of the day, and close it with a cash count at the end.")}
        />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Opened")}</th>
              {all ? <th className={th}>{t("Cashier")}</th> : null}
              {view.canAll ? <th className={th}>{t("Branch")}</th> : null}
              <th className={th}>{t("Closed")}</th>
              <th className={`${th} text-right`}>{t("Takings")}</th>
              <th className={`${th} text-right`}>{t("Expected cash")}</th>
              <th className={`${th} text-right`}>{t("Counted")}</th>
              <th className={`${th} text-right`}>{t("Over / short")}</th>
            </tr>
          </thead>
          <tbody>
            {shifts.map((s) => {
              const expected = s.closedAt ? Number(s.expectedCash ?? 0) : (live.get(s.id) ?? 0);
              const diff = s.closedAt && s.countedCash != null ? round2(Number(s.countedCash) - expected) : null;
              return (
                <tr key={s.id} className={tbodyRow}>
                  <td className={td}>
                    <Link href={`/shifts/${s.id}`} className="font-medium hover:underline">
                      {fmt.dateTime(s.openedAt)}
                    </Link>
                  </td>
                  {all ? <td className={`${td} text-muted`}>{s.openedBy.name}</td> : null}
                  {view.canAll ? <td className={`${td} text-muted`}>{s.branch.name}</td> : null}
                  <td className={td}>
                    {s.closedAt ? (
                      <span className="text-muted">
                        {fmt.dateTime(s.closedAt)}
                        {s.closedBy && s.closedById !== s.openedById ? ` · ${s.closedBy.name}` : ""}
                      </span>
                    ) : (
                      <Badge tone="good">{t("Open")}</Badge>
                    )}
                  </td>
                  <td className={`${td} num text-right`}>{fmt.money(salesOf.get(s.id) ?? 0)}</td>
                  <td className={`${td} num text-right text-muted`}>{fmt.money(expected)}</td>
                  <td className={`${td} num text-right`}>
                    {s.countedCash != null ? fmt.money(Number(s.countedCash)) : <span className="text-faint">–</span>}
                  </td>
                  <td
                    className={cn(
                      td,
                      "num text-right font-semibold",
                      diff === null ? "text-faint" : diff < 0 ? "text-bad" : diff > 0 ? "text-warn" : "text-good",
                    )}
                  >
                    {diff === null ? "–" : diff === 0 ? t("Balanced") : `${diff > 0 ? "+" : ""}${fmt.money(diff)}`}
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
