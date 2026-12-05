import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { cn, makeFormatter } from "@/lib/format";
import { Badge, ButtonLink, PageHeader, Stat, TableWrap, tbodyRow, td, th, theadRow } from "@/components/ui";
import { getT, titled } from "@/lib/i18n-server";
import { round2 } from "@/lib/pricing";
import { round4 } from "@/lib/stock-math";

export const generateMetadata = titled("Stock count");

export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("inventory:view");
  const { id } = await params;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();

  const count = await prisma.stockCount.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      lines: { include: { inventoryItem: { select: { name: true, unit: true, isPrep: true } } } },
    },
  });
  if (!count) notFound();

  const lines = count.lines
    .map((l) => {
      const expected = Number(l.expected);
      const counted = Number(l.counted);
      const diff = round4(counted - expected);
      return {
        id: l.id,
        name: l.inventoryItem.name,
        unit: l.inventoryItem.unit,
        isPrep: l.inventoryItem.isPrep,
        expected,
        counted,
        diff,
        pct: expected > 0 ? diff / expected : null,
        value: round2(diff * Number(l.unitCost)),
      };
    })
    // Biggest money first: that is where to look.
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.name.localeCompare(b.name));
  const loss = round2(lines.filter((l) => l.value < 0).reduce((s, l) => s + l.value, 0));
  const gain = round2(lines.filter((l) => l.value > 0).reduce((s, l) => s + l.value, 0));
  const off = lines.filter((l) => l.diff !== 0).length;

  return (
    <div className="max-w-5xl">
      <ButtonLink href="/inventory/counts" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Count history")}
      </ButtonLink>
      <PageHeader
        eyebrow={fmt.dateTime(count.createdAt)}
        title={t("Stock count")}
        description={`${t("by {name}", { name: count.createdBy.name })}${count.note ? ` · ${count.note}` : ""}`}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat emphasis label={t("Net variance")} value={`${loss + gain > 0 ? "+" : ""}${fmt.money(round2(loss + gain))}`} sub={t("Counted minus expected, at unit cost")} />
        <Stat label={t("Missing")} value={fmt.money(loss)} sub={t("Less on the shelf than the system expected")} />
        <Stat label={t("Extra")} value={fmt.money(gain)} sub={t("More on the shelf than expected")} />
        <Stat label={t("Items off")} value={`${off} / ${lines.length}`} sub={off ? t("Stock was corrected to the count") : t("Every count matched")} />
      </div>

      <TableWrap>
        <thead>
          <tr className={theadRow}>
            <th className={th}>{t("Item")}</th>
            <th className={`${th} text-right`}>{t("Expected")}</th>
            <th className={`${th} text-right`}>{t("Counted")}</th>
            <th className={`${th} text-right`}>{t("Difference")}</th>
            <th className={`${th} text-right`}>{t("Value")}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id} className={tbodyRow}>
              <td className={td}>
                <p className="flex items-center gap-2 font-medium">
                  {l.name}
                  {l.isPrep ? <Badge tone="accent">{t("Prep")}</Badge> : null}
                </p>
              </td>
              <td className={`${td} num text-right text-muted`}>
                {fmt.number(l.expected, 3)} {l.unit}
              </td>
              <td className={`${td} num text-right`}>
                {fmt.number(l.counted, 3)} {l.unit}
              </td>
              <td className={cn(td, "num text-right", l.diff < 0 ? "text-bad" : l.diff > 0 ? "text-good" : "text-faint")}>
                {l.diff === 0 ? (
                  "–"
                ) : (
                  <>
                    {l.diff > 0 ? "+" : ""}
                    {fmt.number(l.diff, 3)} {l.unit}
                    {l.pct !== null ? <span className="block text-[12px]">{`${l.diff > 0 ? "+" : ""}${fmt.percent(l.pct)}`}</span> : null}
                  </>
                )}
              </td>
              <td className={cn(td, "num text-right font-medium", l.value < 0 ? "text-bad" : l.value > 0 ? "text-good" : "text-faint")}>
                {l.value === 0 ? "–" : `${l.value > 0 ? "+" : ""}${fmt.money(l.value)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </div>
  );
}
