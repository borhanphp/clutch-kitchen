"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Building2,
  Clock,
  Eye,
  EyeOff,
  FolderPlus,
  Pencil,
  Plus,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Badge, Button, ButtonLink, Card, EmptyState, Field, Input, PageHeader } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import { needsCost, unitNeeds } from "@/lib/stock-math";
import { useT } from "@/components/i18n-provider";
import type { StockOption } from "@/components/ingredient-rows";
import { ItemEditor } from "./item-editor";

type Recipe = { inventoryItemId: string; quantityUsed: number };
export type Modifier = {
  id: string;
  name: string;
  kind: "ADD" | "REMOVE";
  price: number;
  ingredients: { inventoryItemId: string; quantity: number }[];
};
export type Item = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  cost: number | null;
  active: boolean;
  archived: boolean;
  sold: boolean;
  categoryId: string;
  recipes: Recipe[];
  modifiers: Modifier[];
  // Set meal parts (empty for an ordinary dish); the first dish in each part is the default.
  comboSlots: ComboSlot[];
  // Set meals this dish is part of.
  partOf: string[];
  // Branches where it is switched off or priced differently (no entry: sold at the menu price).
  branches: { branchId: string; available: boolean; price: number | null }[];
};
export type ComboSlot = { id: string; name: string; quantity: number; options: { menuItemId: string; extraPrice: number }[] };
/** A dish that can go into a set meal. */
export type Dish = { id: string; name: string; price: number; cost: number | null; active: boolean };
export type Category = { id: string; name: string; sortOrder: number; items: Item[] };
type Stock = StockOption;

export function MenuClient({
  categories,
  inventory,
  canEdit,
}: {
  categories: Category[];
  inventory: Stock[];
  canEdit: boolean;
}) {
  const toast = useToast();
  const { fmt, branches, branch } = useApp();
  const t = useT();
  const [branchItem, setBranchItem] = useState<Item | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | "new" | null>(null);
  const [editingCat, setEditingCat] = useState<Category | "new" | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; label: string; run: () => Promise<void> } | null>(null);

  const stockById = useMemo(() => new Map(inventory.map((s) => [s.id, s])), [inventory]);
  const allItems = useMemo(() => categories.flatMap((c) => c.items), [categories]);
  const dishCost = useCallback(
    (item: Pick<Item, "recipes" | "cost">) => {
      if (!item.recipes.length) return item.cost;
      const needs = unitNeeds(item.recipes, [], (id) => stockById.get(id)?.trimLossPercent ?? 0);
      return needsCost(needs, (id) => stockById.get(id)?.unitCost ?? 0);
    },
    [stockById],
  );
  // Dishes that can go into a set meal: anything not archived and not a set meal itself.
  const dishes: Dish[] = useMemo(
    () =>
      allItems
        .filter((i) => !i.archived && !i.comboSlots.length)
        .map((i) => ({ id: i.id, name: i.name, price: i.price, cost: dishCost(i), active: i.active }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allItems, dishCost],
  );
  const itemById = useMemo(() => new Map(allItems.map((i) => [i.id, i])), [allItems]);
  // A set meal costs its own recipe plus its default dishes.
  const costOf = (item: Item) => {
    if (!item.comboSlots.length) return dishCost(item);
    const own = item.recipes.length ? (dishCost(item) ?? 0) : 0;
    return item.comboSlots.reduce((s, slot) => {
      const dish = itemById.get(slot.options[0]?.menuItemId ?? "");
      return s + (dish ? (dishCost(dish) ?? 0) : 0) * slot.quantity;
    }, own);
  };
  const contents = (item: Item) =>
    item.comboSlots
      .map((slot) => {
        const names = slot.options.map((o) => itemById.get(o.menuItemId)?.name ?? "?").join(` ${t("or")} `);
        return slot.quantity > 1 ? `${slot.quantity}× ${names}` : names;
      })
      .join(" · ");

  async function mutate(url: string, method: string, body: unknown, success: string) {
    const res = await api<{ archived?: boolean }>(url, { method, body, refresh: true });
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(res.data?.archived ? `${success} ${t("(archived because it has sales history)")}` : success);
    return true;
  }

  const totalItems = categories.reduce((s, c) => s + c.items.filter((i) => !i.archived).length, 0);
  const archivedCount = categories.reduce((s, c) => s + c.items.filter((i) => i.archived).length, 0);

  return (
    <div>
      <PageHeader
        title={t("Menu")}
        description={`${t(totalItems === 1 ? "{n} item" : "{n} items", { n: totalItems })} · ${t(categories.length === 1 ? "{n} category" : "{n} categories", { n: categories.length })}`}
        actions={
          canEdit ? (
            <>
              <ButtonLink href="/menu/specials" variant="ghost" icon={Clock}>
                {t("Specials")}
              </ButtonLink>
              {archivedCount ? (
                <Button variant="ghost" icon={showArchived ? EyeOff : Eye} onClick={() => setShowArchived((v) => !v)}>
                  {showArchived ? t("Hide archived ({n})", { n: archivedCount }) : t("Show archived ({n})", { n: archivedCount })}
                </Button>
              ) : null}
              <Button variant="secondary" icon={FolderPlus} onClick={() => setEditingCat("new")}>
                {t("Category")}
              </Button>
              <Button icon={Plus} onClick={() => setEditingItem("new")} disabled={!categories.length}>
                {t("Menu item")}
              </Button>
            </>
          ) : (
            <ButtonLink href="/menu/specials" variant="ghost" icon={Clock}>
              {t("Specials")}
            </ButtonLink>
          )
        }
      />

      {categories.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title={t("No menu yet")}
          description={t("Create a category, then add items with prices and recipes.")}
          action={canEdit ? <Button onClick={() => setEditingCat("new")}>{t("Create category")}</Button> : null}
        />
      ) : (
        <div className="space-y-4">
          {categories.map((cat) => {
            const items = cat.items.filter((i) => showArchived || !i.archived);
            return (
              <Card key={cat.id} padded={false}>
                <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                  <h2 className="font-semibold tracking-tight">
                    {cat.name}
                    <span className="num ml-2 text-[13px] font-normal text-faint">{items.length}</span>
                  </h2>
                  {canEdit ? (
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditingCat(cat)} aria-label={t("Edit {name}", { name: cat.name })} />
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Trash2}
                        aria-label={t("Delete {name}", { name: cat.name })}
                        onClick={() =>
                          setConfirm({
                            title: t("Delete {name}?", { name: cat.name }),
                            body: t("Only empty categories can be deleted."),
                            label: t("Delete category"),
                            run: async () => {
                              if (await mutate(`/api/menu/categories/${cat.id}`, "DELETE", undefined, t("Category deleted"))) setConfirm(null);
                            },
                          })
                        }
                      />
                    </div>
                  ) : null}
                </div>
                {items.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-muted">{t("No items in this category.")}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {items.map((item) => {
                      const cost = costOf(item);
                      const margin = cost != null && item.price > 0 ? (item.price - cost) / item.price : null;
                      return (
                        <li key={item.id} className={cn("flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center", item.archived && "opacity-60")}>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium">{item.name}</p>
                              {item.archived ? (
                                <Badge>{t("Archived")}</Badge>
                              ) : item.active ? null : (
                                <Badge tone="warn">{t("Off menu")}</Badge>
                              )}
                              {canEdit && item.recipes.length ? (
                                <Badge tone="info">{t(item.recipes.length === 1 ? "{n} ingredient" : "{n} ingredients", { n: item.recipes.length })}</Badge>
                              ) : null}
                              {item.modifiers.length ? (
                                <Badge tone="accent">{t(item.modifiers.length === 1 ? "{n} option" : "{n} options", { n: item.modifiers.length })}</Badge>
                              ) : null}
                              {item.comboSlots.length ? <Badge tone="good">{t("Set meal")}</Badge> : null}
                              {(() => {
                                const here = branch ? item.branches.find((b) => b.branchId === branch.id) : undefined;
                                if (!here || branches.length < 2) return null;
                                return here.available ? (
                                  here.price != null ? (
                                    <Badge tone="info">{t("{amount} in {branch}", { amount: fmt.money(here.price), branch: branch!.name })}</Badge>
                                  ) : null
                                ) : (
                                  <Badge tone="warn">{t("Not sold in {branch}", { branch: branch!.name })}</Badge>
                                );
                              })()}
                            </div>
                            {item.comboSlots.length ? <p className="truncate text-[13px] text-ink-2">{contents(item)}</p> : null}
                            {item.description ? <p className="truncate text-[13px] text-muted">{item.description}</p> : null}
                            {item.partOf.length ? (
                              <p className="truncate text-[12px] text-faint">{t("In set meal: {names}", { names: item.partOf.join(", ") })}</p>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-5">
                            {canEdit ? (
                              <div className="text-right text-[12.5px]">
                                <p className="text-faint">{t("Cost {amount}", { amount: cost != null ? fmt.money(cost) : "—" })}</p>
                                {margin != null ? (
                                  <p className={cn("num", margin < 0.6 ? "text-warn" : "text-good")}>{t("{pct} margin", { pct: fmt.percent(margin) })}</p>
                                ) : null}
                              </div>
                            ) : null}
                            <p className="num w-20 text-right font-semibold">{fmt.money(item.price)}</p>
                            {canEdit ? (
                              <div className="flex gap-1">
                                {item.archived ? (
                                  <Button size="sm" variant="secondary" icon={ArchiveRestore} onClick={() => mutate(`/api/menu/items/${item.id}`, "PATCH", { archived: false }, t("{name} restored", { name: item.name }))}>
                                    {t("Restore")}
                                  </Button>
                                ) : (
                                  <>
                                    <Button size="sm" variant="secondary" onClick={() => mutate(`/api/menu/items/${item.id}`, "PATCH", { active: !item.active }, item.active ? t("{name} taken off the menu", { name: item.name }) : t("{name} is back on the menu", { name: item.name }))}>
                                      {item.active ? t("Disable") : t("Enable")}
                                    </Button>
                                    <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditingItem(item)} aria-label={t("Edit {name}", { name: item.name })} />
                                    {branches.length > 1 ? (
                                      <Button size="sm" variant="ghost" icon={Building2} onClick={() => setBranchItem(item)} aria-label={t("{name} by branch", { name: item.name })} />
                                    ) : null}
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      icon={item.sold ? Archive : Trash2}
                                      aria-label={item.sold ? t("Archive {name}", { name: item.name }) : t("Delete {name}", { name: item.name })}
                                      onClick={() =>
                                        setConfirm({
                                          title: item.sold ? t("Archive {name}?", { name: item.name }) : t("Delete {name}?", { name: item.name }),
                                          body: item.sold
                                            ? t("This item has been sold, so it will be archived and kept for order history. You can restore it later.")
                                            : t("This permanently removes the item and its recipe."),
                                          label: item.sold ? t("Archive") : t("Delete"),
                                          run: async () => {
                                            if (await mutate(`/api/menu/items/${item.id}`, "DELETE", undefined, t("{name} removed", { name: item.name }))) setConfirm(null);
                                          },
                                        })
                                      }
                                    />
                                  </>
                                )}
                              </div>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {branchItem ? (
        <BranchMenuModal
          item={branchItem}
          onClose={() => setBranchItem(null)}
          onSaved={() => {
            setBranchItem(null);
          }}
        />
      ) : null}
      {editingItem ? (
        <ItemEditor
          item={editingItem === "new" ? null : editingItem}
          categories={categories}
          inventory={inventory}
          dishes={dishes}
          onClose={() => setEditingItem(null)}
          onSaved={() => {
            setEditingItem(null);
          }}
        />
      ) : null}
      {editingCat ? (
        <CategoryEditor
          category={editingCat === "new" ? null : editingCat}
          onClose={() => setEditingCat(null)}
          onSaved={() => {
            setEditingCat(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm?.run()}
        title={confirm?.title ?? ""}
        description={confirm?.body}
        confirmLabel={confirm?.label}
        danger
      />
    </div>
  );
}

function CategoryEditor({ category, onClose, onSaved }: { category: Category | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const t = useT();
  const [name, setName] = useState(category?.name ?? "");
  const [sortOrder, setSortOrder] = useState(category ? String(category.sortOrder) : "");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = { name, sortOrder: sortOrder === "" ? undefined : Number(sortOrder) };
    const res = category
      ? await api(`/api/menu/categories/${category.id}`, { method: "PATCH", body, refresh: true })
      : await api("/api/menu/categories", { body, refresh: true });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(category ? t("Category updated") : t("Category created"));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={category ? t("Edit category") : t("New category")} size="sm">
      <form onSubmit={save} className="space-y-3">
        <Field label={t("Name")}>
          <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder={t("e.g. Desserts")} />
        </Field>
        <Field label={t("Display order")} hint={t("Lower numbers appear first on the menu and POS.")}>
          <Input type="number" step="1" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy || !name.trim()}>
            {busy ? t("Saving…") : t("Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Where one dish is sold and at what price, branch by branch. */
function BranchMenuModal({ item, onClose, onSaved }: { item: Item; onClose: () => void; onSaved: () => void }) {
  const { branches, fmt } = useApp();
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState(() =>
    branches.map((b) => {
      const o = item.branches.find((x) => x.branchId === b.id);
      return { branchId: b.id, name: b.name, available: o?.available ?? true, price: o?.price != null ? String(o.price) : "" };
    }),
  );
  const set = (i: number, patch: Partial<(typeof rows)[number]>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api(`/api/menu/items/${item.id}/branches`, {
      method: "PUT",
      body: { branches: rows.map((r) => ({ branchId: r.branchId, available: r.available, price: r.price.trim() === "" ? null : Number(r.price) })) },
      refresh: true,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("{name} updated", { name: item.name }));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={t("{name} by branch", { name: item.name })}>
      <form onSubmit={save} className="space-y-3">
        <p className="text-[13px] text-muted">
          {t("Menu price {amount}. Leave the price empty to use it.", { amount: fmt.money(item.price) })}
        </p>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {rows.map((r, i) => (
            <li key={r.branchId} className="flex items-center gap-3 px-3 py-2">
              <label className="flex flex-1 items-center gap-2 text-[13.5px]">
                <input type="checkbox" checked={r.available} onChange={(e) => set(i, { available: e.target.checked })} />
                {r.name}
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                className="w-32"
                placeholder={String(item.price)}
                value={r.price}
                disabled={!r.available}
                onChange={(e) => set(i, { price: e.target.value })}
                aria-label={t("Price in {branch}", { branch: r.name })}
              />
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t("Saving…") : t("Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
