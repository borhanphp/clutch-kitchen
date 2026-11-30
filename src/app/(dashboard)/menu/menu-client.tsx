"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Eye,
  EyeOff,
  FolderPlus,
  Pencil,
  Plus,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, TextArea } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import { fromStockUnits, preferredUnit, toStockUnits, unitOptions } from "@/lib/units";

type Recipe = { inventoryItemId: string; quantityUsed: number };
type Item = {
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
};
type Category = { id: string; name: string; sortOrder: number; items: Item[] };
type Stock = { id: string; name: string; unit: string; unitCost: number };

export function MenuClient({
  categories,
  inventory,
  canEdit,
}: {
  categories: Category[];
  inventory: Stock[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { fmt } = useApp();
  const [showArchived, setShowArchived] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | "new" | null>(null);
  const [editingCat, setEditingCat] = useState<Category | "new" | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; label: string; run: () => Promise<void> } | null>(null);

  const stockById = useMemo(() => new Map(inventory.map((s) => [s.id, s])), [inventory]);
  const costOf = (item: Pick<Item, "recipes" | "cost">) =>
    item.recipes.length
      ? item.recipes.reduce((s, r) => s + r.quantityUsed * (stockById.get(r.inventoryItemId)?.unitCost ?? 0), 0)
      : item.cost;

  async function mutate(url: string, method: string, body: unknown, success: string) {
    const res = await api<{ archived?: boolean }>(url, { method, body });
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(res.data?.archived ? `${success} (archived because it has sales history)` : success);
    router.refresh();
    return true;
  }

  const totalItems = categories.reduce((s, c) => s + c.items.filter((i) => !i.archived).length, 0);
  const archivedCount = categories.reduce((s, c) => s + c.items.filter((i) => i.archived).length, 0);

  return (
    <div>
      <PageHeader
        title="Menu"
        description={`${totalItems} items across ${categories.length} categories`}
        actions={
          canEdit ? (
            <>
              {archivedCount ? (
                <Button variant="ghost" icon={showArchived ? EyeOff : Eye} onClick={() => setShowArchived((v) => !v)}>
                  {showArchived ? "Hide" : "Show"} archived ({archivedCount})
                </Button>
              ) : null}
              <Button variant="secondary" icon={FolderPlus} onClick={() => setEditingCat("new")}>
                Category
              </Button>
              <Button icon={Plus} onClick={() => setEditingItem("new")} disabled={!categories.length}>
                Menu item
              </Button>
            </>
          ) : null
        }
      />

      {categories.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title="No menu yet"
          description="Create a category, then add items with prices and recipes."
          action={canEdit ? <Button onClick={() => setEditingCat("new")}>Create category</Button> : null}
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
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditingCat(cat)} aria-label={`Edit ${cat.name}`} />
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Trash2}
                        aria-label={`Delete ${cat.name}`}
                        onClick={() =>
                          setConfirm({
                            title: `Delete ${cat.name}?`,
                            body: "Only empty categories can be deleted.",
                            label: "Delete category",
                            run: async () => {
                              if (await mutate(`/api/menu/categories/${cat.id}`, "DELETE", undefined, "Category deleted")) setConfirm(null);
                            },
                          })
                        }
                      />
                    </div>
                  ) : null}
                </div>
                {items.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-muted">No items in this category.</p>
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
                                <Badge>Archived</Badge>
                              ) : item.active ? null : (
                                <Badge tone="warn">Off menu</Badge>
                              )}
                              {canEdit && item.recipes.length ? (
                                <Badge tone="info">{item.recipes.length} ingredients</Badge>
                              ) : null}
                            </div>
                            {item.description ? <p className="truncate text-[13px] text-muted">{item.description}</p> : null}
                          </div>
                          <div className="flex items-center gap-5">
                            {canEdit ? (
                              <div className="text-right text-[12.5px]">
                                <p className="text-faint">Cost {cost != null ? fmt.money(cost) : "—"}</p>
                                {margin != null ? (
                                  <p className={cn("num", margin < 0.6 ? "text-warn" : "text-good")}>{fmt.percent(margin)} margin</p>
                                ) : null}
                              </div>
                            ) : null}
                            <p className="num w-20 text-right font-semibold">{fmt.money(item.price)}</p>
                            {canEdit ? (
                              <div className="flex gap-1">
                                {item.archived ? (
                                  <Button size="sm" variant="secondary" icon={ArchiveRestore} onClick={() => mutate(`/api/menu/items/${item.id}`, "PATCH", { archived: false }, `${item.name} restored`)}>
                                    Restore
                                  </Button>
                                ) : (
                                  <>
                                    <Button size="sm" variant="secondary" onClick={() => mutate(`/api/menu/items/${item.id}`, "PATCH", { active: !item.active }, item.active ? `${item.name} taken off the menu` : `${item.name} is back on the menu`)}>
                                      {item.active ? "Disable" : "Enable"}
                                    </Button>
                                    <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditingItem(item)} aria-label={`Edit ${item.name}`} />
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      icon={item.sold ? Archive : Trash2}
                                      aria-label={`${item.sold ? "Archive" : "Delete"} ${item.name}`}
                                      onClick={() =>
                                        setConfirm({
                                          title: `${item.sold ? "Archive" : "Delete"} ${item.name}?`,
                                          body: item.sold
                                            ? "This item has been sold, so it will be archived and kept for order history. You can restore it later."
                                            : "This permanently removes the item and its recipe.",
                                          label: item.sold ? "Archive" : "Delete",
                                          run: async () => {
                                            if (await mutate(`/api/menu/items/${item.id}`, "DELETE", undefined, `${item.name} removed`)) setConfirm(null);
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

      {editingItem ? (
        <ItemEditor
          item={editingItem === "new" ? null : editingItem}
          categories={categories}
          inventory={inventory}
          onClose={() => setEditingItem(null)}
          onSaved={() => {
            setEditingItem(null);
            router.refresh();
          }}
        />
      ) : null}
      {editingCat ? (
        <CategoryEditor
          category={editingCat === "new" ? null : editingCat}
          onClose={() => setEditingCat(null)}
          onSaved={() => {
            setEditingCat(null);
            router.refresh();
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
  const [name, setName] = useState(category?.name ?? "");
  const [sortOrder, setSortOrder] = useState(category ? String(category.sortOrder) : "");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = { name, sortOrder: sortOrder === "" ? undefined : Number(sortOrder) };
    const res = category
      ? await api(`/api/menu/categories/${category.id}`, { method: "PATCH", body })
      : await api("/api/menu/categories", { body });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(category ? "Category updated" : "Category created");
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={category ? "Edit category" : "New category"} size="sm">
      <form onSubmit={save} className="space-y-3">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="e.g. Desserts" />
        </Field>
        <Field label="Display order" hint="Lower numbers appear first on the menu and POS.">
          <Input type="number" step="1" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !name.trim()}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ItemEditor({
  item,
  categories,
  inventory,
  onClose,
  onSaved,
}: {
  item: Item | null;
  categories: Category[];
  inventory: Stock[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { fmt } = useApp();
  const [form, setForm] = useState({
    name: item?.name ?? "",
    description: item?.description ?? "",
    price: item ? String(item.price) : "",
    cost: item?.cost != null ? String(item.cost) : "",
    categoryId: item?.categoryId ?? categories[0]?.id ?? "",
  });
  const stockById = new Map(inventory.map((s) => [s.id, s]));
  // `unit` is the unit the amount is typed in (e.g. g); it is converted to the stock unit (e.g. kg) on save.
  const [recipes, setRecipes] = useState<{ inventoryItemId: string; quantityUsed: string; unit: string }[]>(
    () =>
      item?.recipes.map((r) => {
        const unit = preferredUnit(stockById.get(r.inventoryItemId)?.unit ?? "", r.quantityUsed);
        return { inventoryItemId: r.inventoryItemId, quantityUsed: String(fromStockUnits(r.quantityUsed, unit)), unit: unit.label };
      }) ?? [],
  );
  const [busy, setBusy] = useState(false);

  const stockQty = (r: (typeof recipes)[number]) => {
    const options = unitOptions(stockById.get(r.inventoryItemId)?.unit ?? "");
    return toStockUnits(Number(r.quantityUsed) || 0, options.find((o) => o.label === r.unit) ?? options[0]);
  };
  const recipeCost = recipes.reduce((s, r) => s + stockQty(r) * (stockById.get(r.inventoryItemId)?.unitCost ?? 0), 0);
  const price = Number(form.price) || 0;
  const cost = recipes.length ? recipeCost : Number(form.cost) || 0;
  const margin = price > 0 ? (price - cost) / price : 0;
  const used = new Set(recipes.map((r) => r.inventoryItemId));
  const recipeInvalid = recipes.some((r) => !r.inventoryItemId || !(stockQty(r) > 0));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = {
      name: form.name,
      description: form.description || null,
      price: Number(form.price),
      cost: form.cost === "" ? null : Number(form.cost),
      categoryId: form.categoryId,
      recipes: recipes.map((r) => ({ inventoryItemId: r.inventoryItemId, quantityUsed: stockQty(r) })),
    };
    const res = item ? await api(`/api/menu/items/${item.id}`, { method: "PATCH", body }) : await api("/api/menu/items", { body });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(item ? `${form.name} updated` : `${form.name} added to the menu`);
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={item ? `Edit ${item.name}` : "New menu item"} size="lg">
      <form onSubmit={save}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} />
          </Field>
          <Field label="Category">
            <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} required>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Price">
            <Input type="number" step="0.01" min="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
          </Field>
          <Field label="Fallback cost" hint="Used only when there is no recipe.">
            <Input type="number" step="0.01" min="0" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} disabled={recipes.length > 0} />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <TextArea rows={2} maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h3 className="text-[14px] font-semibold">Recipe</h3>
              <p className="text-[12.5px] text-muted">Ingredients used for one of this item (one plate, one piece), e.g. 250 g of meat. Deducted from stock on each POS sale or manual usage entry.</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={Plus}
              disabled={inventory.length === used.size}
              onClick={() => {
                const next = inventory.find((s) => !used.has(s.id));
                setRecipes([...recipes, { inventoryItemId: next?.id ?? "", quantityUsed: "", unit: next?.unit ?? "" }]);
              }}
            >
              Ingredient
            </Button>
          </div>
          {recipes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-strong px-3 py-4 text-center text-[13px] text-muted">
              No recipe. Food cost uses the fallback cost.
            </p>
          ) : (
            <div className="space-y-2">
              {recipes.map((r, idx) => {
                const stock = stockById.get(r.inventoryItemId);
                const lineCost = stockQty(r) * (stock?.unitCost ?? 0);
                const options = unitOptions(stock?.unit ?? "");
                return (
                  <div key={idx} className="grid grid-cols-[1fr_130px_80px_32px] items-center gap-2">
                    <Select
                      value={r.inventoryItemId}
                      aria-label="Ingredient"
                      onChange={(e) =>
                        setRecipes(
                          recipes.map((x, i) =>
                            i === idx ? { ...x, inventoryItemId: e.target.value, unit: stockById.get(e.target.value)?.unit ?? "" } : x,
                          ),
                        )
                      }
                    >
                      {inventory
                        .filter((s) => s.id === r.inventoryItemId || !used.has(s.id))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                    </Select>
                    <div className="relative">
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="Qty"
                        aria-label="Quantity used"
                        value={r.quantityUsed}
                        onChange={(e) => setRecipes(recipes.map((x, i) => (i === idx ? { ...x, quantityUsed: e.target.value } : x)))}
                        className={options.length > 1 ? "pr-14" : "pr-10"}
                      />
                      {options.length > 1 ? (
                        <select
                          aria-label="Unit"
                          value={r.unit}
                          onChange={(e) => setRecipes(recipes.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)))}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded bg-transparent text-[12px] text-muted outline-none"
                        >
                          {options.map((o) => (
                            <option key={o.label} value={o.label}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-faint">{stock?.unit}</span>
                      )}
                    </div>
                    <span className="num text-right text-[13px] text-muted">{fmt.money(lineCost)}</span>
                    <button type="button" onClick={() => setRecipes(recipes.filter((_, i) => i !== idx))} className="grid place-items-center text-faint hover:text-bad" aria-label="Remove ingredient">
                      <X className="size-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3 rounded-xl bg-sunken p-3 text-center">
          <div>
            <p className="text-[12px] text-muted">Food cost</p>
            <p className="num font-semibold">{fmt.money(cost)}</p>
          </div>
          <div>
            <p className="text-[12px] text-muted">Profit / portion</p>
            <p className="num font-semibold">{fmt.money(price - cost)}</p>
          </div>
          <div>
            <p className="text-[12px] text-muted">Margin</p>
            <p className={cn("num font-semibold", margin < 0.6 ? "text-warn" : "text-good")}>{fmt.percent(margin)}</p>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || recipeInvalid}>
            {busy ? "Saving…" : item ? "Save changes" : "Add item"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
