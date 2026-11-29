"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Button, ButtonLink, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/client-api";

type Stock = { id: string; name: string; unit: string; unitCost: number; quantity: number; supplierId: string | null };
type Line = { key: number; inventoryItemId: string; quantity: string; unitCost: string };

let k = 0;

export function ReceiveForm({ inventory, suppliers }: { inventory: Stock[]; suppliers: { id: string; name: string }[] }) {
  const router = useRouter();
  const toast = useToast();
  const { fmt } = useApp();
  const [supplierId, setSupplierId] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [updateCost, setUpdateCost] = useState(true);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);

  const byId = new Map(inventory.map((i) => [i.id, i]));
  const used = new Set(lines.map((l) => l.inventoryItemId));
  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0), 0);
  const invalid = !lines.length || lines.some((l) => !l.inventoryItemId || !(Number(l.quantity) > 0) || l.unitCost === "" || Number(l.unitCost) < 0);

  function addLine(id?: string) {
    const item = id ? byId.get(id) : inventory.find((i) => !used.has(i.id));
    if (!item) return;
    setLines((prev) => [...prev, { key: ++k, inventoryItemId: item.id, quantity: "", unitCost: String(item.unitCost) }]);
  }

  function addSupplierItems(sid: string) {
    const items = inventory.filter((i) => i.supplierId === sid && !used.has(i.id));
    setLines((prev) => [...prev, ...items.map((i) => ({ key: ++k, inventoryItemId: i.id, quantity: "", unitCost: String(i.unitCost) }))]);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api("/api/purchases", {
      body: {
        supplierId: supplierId || null,
        reference: reference || undefined,
        note: note || undefined,
        updateCost,
        lines: lines.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: Number(l.quantity), unitCost: Number(l.unitCost) })),
      },
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Delivery received · ${fmt.money(total)}`);
    router.push("/purchases");
    router.refresh();
  }

  if (!inventory.length) {
    return <EmptyState title="No stock items" description="Create stock items on the Inventory page first." action={<ButtonLink href="/inventory">Go to inventory</ButtonLink>} />;
  }

  const supplierHasItems = supplierId && inventory.some((i) => i.supplierId === supplierId && !used.has(i.id));

  return (
    <form onSubmit={submit} className="max-w-4xl">
      <ButtonLink href="/purchases" variant="ghost" size="sm" icon={ArrowLeft} className="-ml-2 mb-3">
        Deliveries
      </ButtonLink>
      <PageHeader title="Receive delivery" description="Adds stock and records what you paid per unit." />

      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Supplier">
            <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">No supplier</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Invoice / reference">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} placeholder="INV-1042" />
          </Field>
          <Field label="Note">
            <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          </Field>
        </div>
      </Card>

      <Card className="mt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Lines</h2>
          <div className="flex gap-2">
            {supplierHasItems ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => addSupplierItems(supplierId)}>
                Add this supplier&apos;s items
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="secondary" icon={Plus} onClick={() => addLine()} disabled={used.size === inventory.length}>
              Line
            </Button>
          </div>
        </div>

        {lines.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong py-8 text-center text-sm text-muted">Add the items in this delivery.</p>
        ) : (
          <div className="space-y-2">
            <div className="hidden grid-cols-[1fr_140px_140px_110px_32px] gap-2 px-1 text-[12px] font-medium text-muted sm:grid">
              <span>Item</span>
              <span>Quantity</span>
              <span>Unit cost</span>
              <span className="text-right">Line total</span>
              <span />
            </div>
            {lines.map((l) => {
              const item = byId.get(l.inventoryItemId);
              const changed = item && l.unitCost !== "" && Math.abs(Number(l.unitCost) - item.unitCost) > 0.0001;
              return (
                <div key={l.key} className="grid grid-cols-2 items-start gap-2 rounded-lg border border-line p-2 sm:grid-cols-[1fr_140px_140px_110px_32px] sm:border-0 sm:p-0">
                  <Select
                    className="col-span-2 sm:col-span-1"
                    value={l.inventoryItemId}
                    aria-label="Item"
                    onChange={(e) => {
                      const next = byId.get(e.target.value);
                      setLines(lines.map((x) => (x.key === l.key ? { ...x, inventoryItemId: e.target.value, unitCost: next ? String(next.unitCost) : x.unitCost } : x)));
                    }}
                  >
                    {inventory
                      .filter((i) => i.id === l.inventoryItemId || !used.has(i.id))
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({fmt.number(i.quantity, 2)} {i.unit} on hand)
                        </option>
                      ))}
                  </Select>
                  <div className="relative">
                    <Input type="number" step="any" min="0" placeholder="Qty" aria-label="Quantity" value={l.quantity} onChange={(e) => setLines(lines.map((x) => (x.key === l.key ? { ...x, quantity: e.target.value } : x)))} className="pr-10" />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-faint">{item?.unit}</span>
                  </div>
                  <div>
                    <Input type="number" step="any" min="0" aria-label="Unit cost" value={l.unitCost} onChange={(e) => setLines(lines.map((x) => (x.key === l.key ? { ...x, unitCost: e.target.value } : x)))} />
                    {changed ? <p className="mt-0.5 text-[11.5px] text-warn">was {fmt.money(item.unitCost)}</p> : null}
                  </div>
                  <p className="num self-center text-right text-sm">{fmt.money((Number(l.quantity) || 0) * (Number(l.unitCost) || 0))}</p>
                  <button type="button" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="grid h-9 place-items-center text-faint hover:text-bad" aria-label="Remove line">
                    <X className="size-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={updateCost} onChange={(e) => setUpdateCost(e.target.checked)} className="size-4 accent-ink" />
            Update unit costs (weighted average)
          </label>
          <div className="flex items-center gap-4">
            <p className="text-sm text-muted">
              Total <span className="num ml-1 text-lg font-semibold text-ink">{fmt.money(total)}</span>
            </p>
            <Button type="submit" disabled={busy || invalid}>
              {busy ? "Receiving…" : "Receive stock"}
            </Button>
          </div>
        </div>
      </Card>
      <p className="mt-3 text-[12.5px] text-muted">
        Deliveries are stock (an asset), not an expense. Their cost reaches your P&amp;L as COGS when the ingredients are sold, or as waste.
      </p>
    </form>
  );
}
