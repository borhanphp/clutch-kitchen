import Link from "next/link";
import { ArrowLeft, ListChecks } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { cn, makeFormatter } from "@/lib/format";
import { ButtonLink, EmptyState, PageHeader, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";
import { round2 } from "@/lib/pricing";

export const generateMetadata = titled("Count history");

export default async function CountHistoryPage() {
  const session = await requireCapability("inventory:view");
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();

  const counts = await prisma.stockCount.findMany({
    take: 100,
    orderBy: { createdAt: "desc" },
    include: {
      createdBy: { select: { name: true } },
      lines: { select: { expected: true, counted: true, unitCost: true } },
    },
  });
  const rows = counts.map((c) => {
    let loss = 0;
    let gain = 0;
    let off = 0;
    for (const l of c.lines) {
      const value = (Number(l.counted) - Number(l.expected)) * Number(l.unitCost);
      if (Number(l.counted) !== Number(l.expected)) off++;
      if (value < 0) loss += value;
      else gain += value;
    }
    return { ...c, items: c.lines.length, off, loss: round2(loss), gain: round2(gain), net: round2(loss + gain) };
  });

  return (
    <div>
      <ButtonLink href="/inventory" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Inventory")}
      </ButtonLink>
      <PageHeader
        title={t("Count history")}
        description={t("Each stock take: how far what was counted was from what the system expected. Losses here are stock that left without a sale, waste entry or prep batch.")}
        actions={
          can(session.user.role, "inventory:edit") ? (
            <ButtonLink href="/inventory/count" icon={ListChecks} variant="primary">
              {t("Count stock")}
            </ButtonLink>
          ) : null
        }
      />

      {rows.length === 0 ? (
        <EmptyState icon={ListChecks} title={t("No counts yet")} description={t("Count your stock to see where it goes missing.")} />
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>{t("Date")}</th>
              <th className={th}>{t("By")}</th>
              <th className={`${th} text-right`}>{t("Items counted")}</th>
              <th className={`${th} text-right`}>{t("Off")}</th>
              <th className={`${th} text-right`}>{t("Missing")}</th>
              <th className={`${th} text-right`}>{t("Extra")}</th>
              <th className={`${th} text-right`}>{t("Net variance")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={tbodyRow}>
                <td className={td}>
                  <Link href={`/inventory/counts/${r.id}`} className="font-medium hover:underline">
                    {fmt.dateTime(r.createdAt)}
                  </Link>
                  {r.note ? <p className="text-[12px] text-muted">{r.note}</p> : null}
                </td>
                <td className={`${td} text-muted`}>{r.createdBy.name}</td>
                <td className={`${td} num text-right`}>{r.items}</td>
                <td className={`${td} num text-right`}>{r.off}</td>
                <td className={`${td} num text-right text-bad`}>{r.loss ? fmt.money(r.loss) : <span className="text-faint">–</span>}</td>
                <td className={`${td} num text-right text-good`}>{r.gain ? `+${fmt.money(r.gain)}` : <span className="text-faint">–</span>}</td>
                <td className={cn(td, "num text-right font-semibold", r.net < 0 ? "text-bad" : r.net > 0 ? "text-good" : "text-muted")}>
                  {r.net > 0 ? "+" : ""}
                  {fmt.money(r.net)}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}
