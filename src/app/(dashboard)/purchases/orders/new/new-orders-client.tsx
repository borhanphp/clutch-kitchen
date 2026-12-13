"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { Button, ButtonLink, Card, PageHeader } from "@/components/ui";
import { api } from "@/lib/client-api";
import type { ReorderRow } from "@/lib/purchase-orders";
import {
  includedLines,
  nextKey,
  orderBody,
  orderInvalid,
  orderTotal,
  OrderEditor,
  type DraftOrder,
  type PoStock,
  type PoSupplier,
} from "../order-editor";

/** One draft order per preferred supplier, holding that supplier's low stock. */
function initialOrders(suggestions: ReorderRow[], suppliers: PoSupplier[]): DraftOrder[] {
  const known = new Set(suppliers.map((s) => s.id));
  const groups = new Map<string, ReorderRow[]>();
  for (const r of suggestions) {
    const key = r.supplierId && known.has(r.supplierId) ? r.supplierId : "";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const name = (id: string) => suppliers.find((s) => s.id === id)?.name ?? "";
  return [...groups.entries()]
    // Orders with a supplier first, alphabetically; unassigned stock last.
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : name(a).localeCompare(name(b))))
    .map(([supplierId, rows]) => ({
      key: nextKey(),
      supplierId,
      note: "",
      expectedAt: "",
      lines: rows.map((r) => ({
        key: nextKey(),
        inventoryItemId: r.id,
        quantity: r.suggested > 0 ? String(r.suggested) : "",
        unitCost: String(r.unitCost),
        // Already fully covered by an open order: shown, but left out unless ticked.
        include: r.suggested > 0,
        hint: { reorderLevel: r.reorderLevel, target: r.target, onOrder: r.onOrder },
      })),
    }));
}

export function NewOrdersClient({
  suggestions,
  stock,
  suppliers,
}: {
  suggestions: ReorderRow[];
  stock: PoStock[];
  suppliers: PoSupplier[];
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { fmt } = useApp();
  const [orders, setOrders] = useState<DraftOrder[]>(() => {
    const start = initialOrders(suggestions, suppliers);
    return start.length ? start : [{ key: nextKey(), supplierId: "", note: "", expectedAt: "", lines: [] }];
  });
  const [busy, setBusy] = useState(false);

  // Orders that will actually be created: anything with at least one ticked line.
  const live = orders.filter((o) => includedLines(o).length > 0);
  const invalid = live.length === 0 || live.some(orderInvalid);
  const total = live.reduce((s, o) => s + orderTotal(o), 0);

  // Items ticked on more than one order, so the buyer does not order them twice.
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of orders) for (const l of includedLines(o)) m.set(l.inventoryItemId, (m.get(l.inventoryItemId) ?? 0) + 1);
    return m;
  }, [orders]);
  const duplicates = new Set([...counts].filter(([, n]) => n > 1).map(([id]) => id));

  async function submit() {
    if (invalid) return;
    setBusy(true);
    const res = await api<{ id: string; number: number }[]>("/api/purchase-orders", { body: { orders: live.map(orderBody) } });
    if (!res.ok) {
      setBusy(false);
      return toast.error(res.error);
    }
    // Stay busy until the next page shows: pressing again in between would save it twice.
    toast.success(
      res.data.length === 1
        ? t("Purchase order #{n} drafted", { n: res.data[0].number })
        : t("{n} purchase orders drafted", { n: res.data.length }),
    );
    router.push(res.data.length === 1 ? `/purchases/orders/${res.data[0].id}` : "/purchases/orders");
    router.refresh();
  }

  return (
    <div className="max-w-5xl">
      <ButtonLink href="/purchases/orders" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        {t("Purchase orders")}
      </ButtonLink>
      <PageHeader
        title={t("New purchase order")}
        description={
          suggestions.length
            ? t(suggestions.length === 1 ? "{n} item is at or below its reorder level. The quantity tops it back up, less anything already on order." : "{n} items are at or below their reorder level. Quantities top them back up, less anything already on order.", { n: suggestions.length })
            : t("Nothing is low right now. Add the items you want to order.")
        }
      />

      <div className="space-y-4">
        {orders.map((o) => (
          <Card key={o.key}>
            <OrderEditor
              order={o}
              stock={stock}
              suppliers={suppliers}
              takenElsewhere={duplicates}
              onChange={(next) => setOrders((prev) => prev.map((x) => (x.key === o.key ? next : x)))}
              onRemove={orders.length > 1 ? () => setOrders((prev) => prev.filter((x) => x.key !== o.key)) : undefined}
            />
          </Card>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button
          variant="secondary"
          icon={Plus}
          onClick={() => setOrders((prev) => [...prev, { key: nextKey(), supplierId: "", note: "", expectedAt: "", lines: [] }])}
        >
          {t("Another supplier")}
        </Button>
        <div className="flex items-center gap-4">
          <p className="text-sm text-muted">
            {t("Estimated total")} <span className="num ml-1 text-lg font-semibold text-ink">{fmt.money(total)}</span>
          </p>
          <Button onClick={submit} disabled={invalid || busy}>
            {busy
              ? t("Saving…")
              : live.length > 1
                ? t(live.length === 1 ? "Draft {n} order" : "Draft {n} orders", { n: live.length })
                : t("Draft order")}
          </Button>
        </div>
      </div>
      <p className="mt-3 text-[12.5px] text-muted">
        {t("Orders start as drafts. Nothing changes in stock until the delivery is received.")}
      </p>
    </div>
  );
}
