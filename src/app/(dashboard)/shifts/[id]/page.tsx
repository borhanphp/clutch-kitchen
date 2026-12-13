import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import { cn, enumLabel, makeFormatter } from "@/lib/format";
import { Badge, ButtonLink, Card, CardHeader, PageHeader, Stat } from "@/components/ui";
import { ShiftReportActions } from "@/components/shift-controls";
import { getT, titled } from "@/lib/i18n-server";
import { round2 } from "@/lib/pricing";
import { shiftTotals } from "@/lib/shifts";

export const generateMetadata = titled("Shift report");

export const dynamic = "force-dynamic";

export default async function ShiftReportPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability("pos");
  const { id } = await params;
  const settings = await getSettings();
  const fmt = makeFormatter(settings);
  const t = await getT();
  const manager = can(session.user.role, "reports:full");

  const shift = await prisma.shift.findUnique({
    where: { id },
    include: {
      openedBy: { select: { name: true } },
      closedBy: { select: { name: true } },
      movements: { orderBy: { createdAt: "asc" }, include: { user: { select: { name: true } } } },
    },
  });
  if (!shift || (shift.openedById !== session.user.id && !manager)) notFound();

  const open = !shift.closedAt;
  const totals = await shiftTotals(prisma, shift.id, Number(shift.openingCash));
  // A closed shift keeps the figure it was counted against, even if an order is voided later.
  const expected = open ? totals.expectedCash : Number(shift.expectedCash ?? 0);
  const counted = shift.countedCash != null ? Number(shift.countedCash) : null;
  const diff = counted !== null ? round2(counted - expected) : null;
  const takings = round2(totals.byMethod.reduce((s, m) => s + m.amount, 0));

  const drawer: { label: string; value: number; sign?: "+" | "−"; strong?: boolean }[] = [
    { label: t("Opening cash"), value: totals.openingCash },
    { label: t("Cash sales"), value: totals.cashSales, sign: "+" },
    { label: t("Paid in"), value: totals.payIns, sign: "+" },
    { label: t("Paid out"), value: totals.payOuts, sign: "−" },
    ...(totals.cashRefunds.count ? [{ label: t("Cash refunds ({n})", { n: totals.cashRefunds.count }), value: totals.cashRefunds.amount, sign: "−" as const }] : []),
    { label: t("Expected in drawer"), value: expected, strong: true },
  ];

  return (
    <div className="max-w-5xl">
      <ButtonLink href="/shifts" variant="ghost" size="sm" icon={ArrowLeft} className="no-print -ml-2 mb-3">
        {t("Shifts")}
      </ButtonLink>
      <PageHeader
        eyebrow={settings.restaurantName}
        title={t("Shift report")}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {open ? <Badge tone="good">{t("Open")}</Badge> : <Badge>{t("Closed")}</Badge>}
            <span>
              {shift.openedBy.name} · {fmt.dateTime(shift.openedAt)}
              {shift.closedAt ? ` → ${fmt.dateTime(shift.closedAt)}` : ""}
            </span>
          </span>
        }
        actions={
          <div className="no-print flex flex-wrap gap-2">
            <ShiftReportActions shiftId={shift.id} open={open} cashierName={shift.openedBy.name} />
          </div>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat emphasis label={t("Takings")} value={fmt.money(takings)} sub={t(totals.orders === 1 ? "{n} order" : "{n} orders", { n: totals.orders })} />
        <Stat label={t("Expected cash")} value={fmt.money(expected)} sub={open ? t("So far") : t("When the shift closed")} />
        <Stat
          label={t("Counted")}
          value={counted !== null ? fmt.money(counted) : "–"}
          sub={shift.closedBy && shift.closedById !== shift.openedById ? t("by {name}", { name: shift.closedBy.name }) : undefined}
        />
        <Stat
          label={t("Over / short")}
          value={diff === null ? "–" : diff === 0 ? t("Balanced") : `${diff > 0 ? "+" : ""}${fmt.money(diff)}`}
          sub={diff === null ? t("Counted when the shift closes") : diff < 0 ? t("Less cash than expected") : diff > 0 ? t("More cash than expected") : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("Cash drawer")} />
          <dl className="space-y-2 text-sm">
            {drawer.map((r) => (
              <div key={r.label} className={cn("flex justify-between", r.strong && "border-t border-line pt-2 font-semibold")}>
                <dt className={r.strong ? "" : "text-muted"}>{r.label}</dt>
                <dd className="num">
                  {r.sign ? `${r.sign} ` : ""}
                  {fmt.money(r.value)}
                </dd>
              </div>
            ))}
            {counted !== null ? (
              <>
                <div className="flex justify-between">
                  <dt className="text-muted">{t("Counted")}</dt>
                  <dd className="num">{fmt.money(counted)}</dd>
                </div>
                <div
                  className={cn(
                    "flex justify-between font-semibold",
                    diff! < 0 ? "text-bad" : diff! > 0 ? "text-warn" : "text-good",
                  )}
                >
                  <dt>{t("Over / short")}</dt>
                  <dd className="num">{diff === 0 ? t("Balanced") : `${diff! > 0 ? "+" : ""}${fmt.money(diff!)}`}</dd>
                </div>
              </>
            ) : null}
          </dl>
        </Card>

        <Card>
          <CardHeader title={t("Payments")} />
          {totals.byMethod.length === 0 ? (
            <p className="text-sm text-muted">{t("No payments on this shift yet.")}</p>
          ) : (
            <dl className="space-y-2 text-sm">
              {totals.byMethod.map((m) => (
                <div key={m.method} className="flex justify-between">
                  <dt className="text-muted">
                    {t(enumLabel(m.method))} <span className="text-faint">· {m.count}</span>
                  </dt>
                  <dd className="num">{fmt.money(m.amount)}</dd>
                </div>
              ))}
              <div className="flex justify-between border-t border-line pt-2 font-semibold">
                <dt>{t("Total")}</dt>
                <dd className="num">{fmt.money(takings)}</dd>
              </div>
            </dl>
          )}
          <dl className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">{t("Discounts given")}</dt>
              <dd className="num">{fmt.money(totals.discounts)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">{t("Tax")}</dt>
              <dd className="num">{fmt.money(totals.tax)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">{t("Tips")}</dt>
              <dd className="num">{fmt.money(totals.tips)}</dd>
            </div>
            {totals.voided.orders ? (
              <div className="flex justify-between text-bad">
                <dt>{t("Voided orders ({n})", { n: totals.voided.orders })}</dt>
                <dd className="num">{fmt.money(totals.voided.amount)}</dd>
              </div>
            ) : null}
          </dl>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title={t("Pay ins and outs")} />
          {shift.movements.length === 0 ? (
            <p className="text-sm text-muted">{t("No cash was added or taken out.")}</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {shift.movements.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-3 py-2">
                  <div>
                    <p className="font-medium">{m.reason}</p>
                    <p className="text-[12px] text-muted">
                      {fmt.time(m.createdAt)} · {m.user.name}
                    </p>
                  </div>
                  <span className={cn("num font-medium", m.type === "PAY_OUT" ? "text-bad" : "text-good")}>
                    {m.type === "PAY_OUT" ? "−" : "+"}
                    {fmt.money(Number(m.amount))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {shift.note || shift.closeNote ? (
          <Card className="lg:col-span-2">
            <CardHeader title={t("Notes")} />
            <div className="space-y-1 text-sm">
              {shift.note ? (
                <p>
                  <span className="text-muted">{t("Opening")}: </span>
                  {shift.note}
                </p>
              ) : null}
              {shift.closeNote ? (
                <p>
                  <span className="text-muted">{t("Closing")}: </span>
                  {shift.closeNote}
                </p>
              ) : null}
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
