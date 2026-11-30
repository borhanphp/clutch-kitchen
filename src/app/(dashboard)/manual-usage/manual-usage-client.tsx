"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CookingPot, Info, Undo2 } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  TableWrap,
  tbodyRow,
  td,
  th,
  theadRow,
} from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import { formatAmount } from "@/lib/units";

type Recipe = { inventoryItemId: string; name: string; unit: string; onHand: number; quantityUsed: number };
type MenuItem = { id: string; name: string; category: string; recipes: Recipe[] };
type Log = {
  id: string;
  name: string;
  quantity: number;
  note: string | null;
  user: string;
  reversed: boolean;
  createdAt: string;
};

export function ManualUsageClient({
  menuItems,
  logs,
  mode,
  allowNegative,
  canUndo,
}: {
  menuItems: MenuItem[];
  logs: Log[];
  mode: "POS" | "MANUAL";
  allowNegative: boolean;
  canUndo: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { fmt, can } = useApp();
  const [menuItemId, setMenuItemId] = useState(menuItems[0]?.id ?? "");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [undoing, setUndoing] = useState<Log | null>(null);

  const selected = menuItems.find((m) => m.id === menuItemId);
  const n = Number(quantity);
  const validQty = quantity !== "" && Number.isInteger(n) && n > 0;

  const preview = useMemo(
    () =>
      (selected?.recipes ?? []).map((r) => {
        const used = validQty ? r.quantityUsed * n : 0;
        return { ...r, used, after: r.onHand - used };
      }),
    [selected, validQty, n],
  );
  const short = preview.filter((r) => r.after < 0);
  const blocked = !allowNegative && short.length > 0;
  const amount = (q: number, unit: string) => formatAmount(q, unit, fmt.number);

  const categories = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const m of menuItems) map.set(m.category, [...(map.get(m.category) ?? []), m]);
    return [...map];
  }, [menuItems]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !validQty) return;
    setBusy(true);
    const res = await api("/api/usage", { body: { menuItemId, quantity: n, note: note || undefined } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Recorded ${n} × ${selected.name}. Stock updated.`);
    setQuantity("");
    setNote("");
    router.refresh();
  }

  return (
    <div>
      <PageHeader
        title="Manual usage"
        description="Enter how many of a menu item were made or sold, and its recipe ingredients are taken out of stock."
        actions={can("reports:full") ? <ButtonLink href="/reports/stock">Stock report</ButtonLink> : null}
      />

      <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 text-[13px] text-ink-2">
        <Info className="mt-0.5 size-4 shrink-0 text-[#1b5fae]" aria-hidden />
        {mode === "POS" ? (
          <p>
            <span className="font-medium text-ink">POS sales already deduct stock automatically.</span> Use this page
            only for items that did not go through the POS, such as staff meals or catering. Otherwise they are counted
            twice. {can("settings") ? "You can switch to manual counting in Settings → Stock." : null}
          </p>
        ) : (
          <p>
            <span className="font-medium text-ink">POS sales do not deduct stock</span> (manual counting is on in
            Settings). Record everything made here so stock levels and the stock report stay correct.
          </p>
        )}
      </div>

      {menuItems.length === 0 ? (
        <EmptyState
          icon={CookingPot}
          title="No menu items have a recipe yet"
          description="Open a menu item and add its ingredients, e.g. Polao → Meat 250 g. Then you can record usage here."
          action={can("menu:edit") ? <ButtonLink href="/menu">Go to menu</ButtonLink> : undefined}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <Card>
            <CardHeader title="Record usage" />
            <form onSubmit={submit} className="space-y-3">
              <Field label="Menu item" htmlFor="mu-item">
                <Select id="mu-item" value={menuItemId} onChange={(e) => setMenuItemId(e.target.value)} required>
                  {categories.map(([cat, items]) => (
                    <optgroup key={cat} label={cat}>
                      {items.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              </Field>
              <Field label="Quantity" htmlFor="mu-qty" hint="Plates, pieces, glasses: however this item is served.">
                <Input
                  id="mu-qty"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="e.g. 5"
                  required
                  autoFocus
                  className="num text-lg"
                />
              </Field>
              <Field label="Note (optional)" htmlFor="mu-note">
                <Input id="mu-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Lunch batch, staff meal" />
              </Field>
              {blocked ? (
                <p className="rounded-lg bg-bad-bg px-3 py-2 text-[13px] text-bad">
                  Not enough {short.map((s) => s.name).join(", ")} in stock. Receive a delivery or adjust stock first.
                </p>
              ) : null}
              <Button type="submit" className="w-full" disabled={busy || !validQty || blocked}>
                {busy ? "Saving…" : validQty && selected ? `Deduct stock for ${n} × ${selected.name}` : "Deduct stock"}
              </Button>
            </form>
          </Card>

          <Card padded={false}>
            <div className="p-5 pb-3">
              <CardHeader
                title="Ingredients used"
                description={selected ? `Recipe for one ${selected.name}, multiplied by the quantity entered.` : undefined}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className={theadRow}>
                    <th className={th}>Ingredient</th>
                    <th className={`${th} text-right`}>Per item</th>
                    <th className={`${th} text-right`}>Used</th>
                    <th className={`${th} text-right`}>In stock</th>
                    <th className={`${th} text-right`}>Left after</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((r) => (
                    <tr key={r.inventoryItemId} className={tbodyRow}>
                      <td className={`${td} font-medium`}>{r.name}</td>
                      <td className={`${td} num text-right text-muted`}>{amount(r.quantityUsed, r.unit)}</td>
                      <td className={`${td} num text-right`}>{validQty ? amount(r.used, r.unit) : "–"}</td>
                      <td className={`${td} num text-right text-muted`}>
                        {fmt.number(r.onHand, 3)} {r.unit}
                      </td>
                      <td className={cn(td, "num text-right font-medium", r.after < 0 ? "text-bad" : "text-ink")}>
                        {validQty ? `${fmt.number(r.after, 3)} ${r.unit}` : "–"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <h2 className="mb-3 mt-6 text-[15px] font-semibold tracking-tight">Recent entries</h2>
      {logs.length === 0 ? (
        <p className="rounded-card border border-dashed border-line-strong py-8 text-center text-sm text-muted">Nothing recorded yet.</p>
      ) : (
        <TableWrap>
          <thead>
            <tr className={theadRow}>
              <th className={th}>When</th>
              <th className={th}>Item</th>
              <th className={`${th} text-right`}>Quantity</th>
              <th className={th}>Note</th>
              <th className={th}>By</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className={cn(tbodyRow, l.reversed && "text-faint")}>
                <td className={`${td} whitespace-nowrap`}>{fmt.dateTime(l.createdAt)}</td>
                <td className={cn(td, "font-medium", l.reversed && "line-through")}>{l.name}</td>
                <td className={cn(td, "num text-right", l.reversed && "line-through")}>{l.quantity}</td>
                <td className={`${td} text-muted`}>{l.note ?? ""}</td>
                <td className={`${td} text-muted`}>{l.user}</td>
                <td className={`${td} text-right`}>
                  {l.reversed ? (
                    <Badge>Undone</Badge>
                  ) : canUndo ? (
                    <Button size="sm" variant="ghost" icon={Undo2} onClick={() => setUndoing(l)}>
                      Undo
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <ConfirmDialog
        open={!!undoing}
        onClose={() => setUndoing(null)}
        title={`Undo ${undoing?.quantity} × ${undoing?.name}?`}
        description="The ingredients go back into stock. The entry stays in the list, marked as undone."
        confirmLabel="Undo"
        danger
        onConfirm={async () => {
          if (!undoing) return;
          const res = await api(`/api/usage/${undoing.id}`, { method: "DELETE" });
          if (!res.ok) return toast.error(res.error);
          toast.success("Entry undone. Ingredients returned to stock.");
          setUndoing(null);
          router.refresh();
        }}
      />
    </div>
  );
}
