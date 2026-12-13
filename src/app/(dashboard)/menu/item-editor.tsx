"use client";

import { useMemo, useState } from "react";
import { Layers, Minus, Plus, X } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Modal } from "@/components/modal";
import { Badge, Button, Field, Input, Select, TextArea } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import { useT } from "@/components/i18n-provider";
import {
  IngredientRows,
  draftCost,
  draftQty,
  draftsInvalid,
  toDraft,
  type IngredientDraft,
  type StockOption,
} from "@/components/ingredient-rows";
import type { Category, Dish, Item } from "./menu-client";

type ModifierDraft = {
  key: string;
  id?: string;
  name: string;
  kind: "ADD" | "REMOVE";
  price: string;
  ingredients: IngredientDraft[]; // ADD: extra stock used
  removes: string[]; // REMOVE: recipe ingredient ids left off
};

type SlotDraft = {
  key: string;
  id?: string;
  name: string;
  quantity: string;
  options: { key: string; menuItemId: string; extraPrice: string }[];
};

let draftSeq = 0;
const draftKey = () => `m${++draftSeq}`;
const blankModifier = (kind: ModifierDraft["kind"]): ModifierDraft => ({
  key: draftKey(),
  name: "",
  kind,
  price: "",
  ingredients: [],
  removes: [],
});
const blankChoice = () => ({ key: draftKey(), menuItemId: "", extraPrice: "" });

export function ItemEditor({
  item,
  categories,
  inventory,
  dishes,
  onClose,
  onSaved,
}: {
  item: Item | null;
  categories: Category[];
  inventory: StockOption[];
  dishes: Dish[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { fmt } = useApp();
  const t = useT();
  const [form, setForm] = useState({
    name: item?.name ?? "",
    description: item?.description ?? "",
    price: item ? String(item.price) : "",
    cost: item?.cost != null ? String(item.cost) : "",
    categoryId: item?.categoryId ?? categories[0]?.id ?? "",
  });
  const stockById = useMemo(() => new Map(inventory.map((s) => [s.id, s])), [inventory]);
  const [recipes, setRecipes] = useState<IngredientDraft[]>(
    () => item?.recipes.map((r) => toDraft(stockById.get(r.inventoryItemId), r.inventoryItemId, r.quantityUsed)) ?? [],
  );
  const [modifiers, setModifiers] = useState<ModifierDraft[]>(
    () =>
      item?.modifiers.map((m) => ({
        key: draftKey(),
        id: m.id,
        name: m.name,
        kind: m.kind,
        price: m.price ? String(m.price) : "",
        ingredients:
          m.kind === "ADD"
            ? m.ingredients.map((i) => toDraft(stockById.get(i.inventoryItemId), i.inventoryItemId, i.quantity))
            : [],
        removes: m.kind === "REMOVE" ? m.ingredients.map((i) => i.inventoryItemId) : [],
      })) ?? [],
  );
  const [slots, setSlots] = useState<SlotDraft[]>(
    () =>
      item?.comboSlots.map((s) => ({
        key: draftKey(),
        id: s.id,
        name: s.name,
        quantity: String(s.quantity),
        options: s.options.map((o) => ({ key: draftKey(), menuItemId: o.menuItemId, extraPrice: o.extraPrice ? String(o.extraPrice) : "" })),
      })) ?? [],
  );
  const [busy, setBusy] = useState(false);
  // A set meal holds other dishes; it cannot hold itself or another set meal.
  const dishOptions = dishes.filter((d) => d.id !== item?.id);
  const dishById = useMemo(() => new Map(dishes.map((d) => [d.id, d])), [dishes]);
  const isCombo = slots.length > 0;
  const slotQty = (s: SlotDraft) => Math.max(1, Math.floor(Number(s.quantity) || 1));
  // Priced and costed with the default (first) dish in each part.
  const separately = slots.reduce((s, slot) => s + (dishById.get(slot.options[0]?.menuItemId)?.price ?? 0) * slotQty(slot), 0);
  const comboCost = slots.reduce((s, slot) => s + (dishById.get(slot.options[0]?.menuItemId)?.cost ?? 0) * slotQty(slot), 0);

  const recipeCost = recipes.reduce((s, r) => s + draftCost(r, stockById.get(r.inventoryItemId)), 0);
  const price = Number(form.price) || 0;
  const cost = isCombo ? recipeCost + comboCost : recipes.length ? recipeCost : Number(form.cost) || 0;
  const margin = price > 0 ? (price - cost) / price : 0;
  const recipeIds = new Set(recipes.map((r) => r.inventoryItemId));
  const invalid =
    draftsInvalid(recipes, stockById) ||
    modifiers.some((m) => !m.name.trim() || (m.kind === "ADD" && draftsInvalid(m.ingredients, stockById))) ||
    slots.some(
      (s) =>
        !s.name.trim() ||
        !s.options.length ||
        s.options.some((o) => !o.menuItemId) ||
        new Set(s.options.map((o) => o.menuItemId)).size !== s.options.length,
    );

  const setSlot = (key: string, patch: Partial<SlotDraft>) =>
    setSlots((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const setChoice = (slotKey: string, choiceKey: string, patch: Partial<SlotDraft["options"][number]>) =>
    setSlots((prev) =>
      prev.map((s) => (s.key === slotKey ? { ...s, options: s.options.map((o) => (o.key === choiceKey ? { ...o, ...patch } : o)) } : s)),
    );

  const setMod = (key: string, patch: Partial<ModifierDraft>) =>
    setModifiers((prev) => prev.map((m) => (m.key === key ? { ...m, ...patch } : m)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = {
      name: form.name,
      description: form.description || null,
      price: Number(form.price),
      cost: form.cost === "" || isCombo ? null : Number(form.cost),
      categoryId: form.categoryId,
      recipes: recipes.map((r) => ({
        inventoryItemId: r.inventoryItemId,
        quantityUsed: draftQty(r, stockById.get(r.inventoryItemId)),
      })),
      modifiers: modifiers.map((m) => ({
        id: m.id,
        name: m.name.trim(),
        kind: m.kind,
        price: Number(m.price) || 0,
        ingredients:
          m.kind === "ADD"
            ? m.ingredients.map((d) => ({ inventoryItemId: d.inventoryItemId, quantity: draftQty(d, stockById.get(d.inventoryItemId)) }))
            : m.removes.filter((id) => recipeIds.has(id)).map((id) => ({ inventoryItemId: id, quantity: 0 })),
      })),
      // Only sent when it is (or was) a set meal, so ordinary edits leave the parts alone.
      comboSlots:
        isCombo || item?.comboSlots.length
          ? slots.map((s) => ({
              id: s.id,
              name: s.name.trim(),
              quantity: slotQty(s),
              options: s.options.map((o) => ({ menuItemId: o.menuItemId, extraPrice: Number(o.extraPrice) || 0 })),
            }))
          : undefined,
    };
    const res = item
      ? await api(`/api/menu/items/${item.id}`, { method: "PATCH", body, refresh: true })
      : await api("/api/menu/items", { body, refresh: true });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(item ? t("{name} updated", { name: form.name }) : t("{name} added to the menu", { name: form.name }));
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={item ? t("Edit {name}", { name: item.name }) : t("New menu item")} size="lg">
      <form onSubmit={save}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Name")}>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} />
          </Field>
          <Field label={t("Category")}>
            <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} required>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Price")}>
            <Input type="number" step="0.01" min="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
          </Field>
          <Field label={t("Fallback cost")} hint={isCombo ? t("A set meal costs the dishes in it.") : t("Used only when there is no recipe.")}>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={isCombo ? "" : form.cost}
              onChange={(e) => setForm({ ...form, cost: e.target.value })}
              disabled={recipes.length > 0 || isCombo}
            />
          </Field>
          <Field label={t("Description")} className="sm:col-span-2">
            <TextArea rows={2} maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold">{t("Set meal")}</h3>
              <p className="text-[12.5px] text-muted">
                {t("Sell several dishes together at one price, e.g. burger + fries + drink. Each dish takes its own recipe from stock.")}
              </p>
            </div>
            {item?.partOf.length ? null : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={isCombo ? Plus : Layers}
                className="shrink-0"
                onClick={() => setSlots([...slots, { key: draftKey(), name: "", quantity: "1", options: [blankChoice()] }])}
              >
                {isCombo ? t("Add part") : t("Make it a set meal")}
              </Button>
            )}
          </div>
          {item?.partOf.length ? (
            <p className="rounded-lg border border-dashed border-line-strong px-3 py-3 text-center text-[13px] text-muted">
              {t("This dish is part of the set meal {names}, so it cannot be a set meal itself.", { names: item.partOf.join(", ") })}
            </p>
          ) : isCombo ? (
            <div className="space-y-2.5">
              {slots.map((s, idx) => (
                <div key={s.key} className="rounded-xl border border-line p-3">
                  <div className="grid grid-cols-[1fr_80px_32px] items-end gap-2">
                    <Field label={t("Part")}>
                      <Input
                        value={s.name}
                        onChange={(e) => setSlot(s.key, { name: e.target.value })}
                        placeholder={idx === 0 ? t("e.g. Main") : t("e.g. Drink")}
                        maxLength={40}
                        required
                      />
                    </Field>
                    <Field label={t("Qty")}>
                      <Input type="number" min="1" max="20" step="1" value={s.quantity} onChange={(e) => setSlot(s.key, { quantity: e.target.value })} className="num" />
                    </Field>
                    <button
                      type="button"
                      onClick={() => setSlots(slots.filter((x) => x.key !== s.key))}
                      className="grid h-10 place-items-center text-faint hover:text-bad"
                      aria-label={t("Remove part")}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <div className="mt-2.5 space-y-1.5">
                    {s.options.map((o, oi) => {
                      const dish = dishById.get(o.menuItemId);
                      return (
                        <div key={o.key} className="grid grid-cols-[1fr_110px_32px] items-center gap-2">
                          <Select
                            value={o.menuItemId}
                            onChange={(e) => setChoice(s.key, o.key, { menuItemId: e.target.value })}
                            aria-label={t("Dish")}
                            required
                          >
                            <option value="">{t("Pick a dish")}</option>
                            {dishOptions.map((d) => (
                              <option key={d.id} value={d.id} disabled={d.id !== o.menuItemId && s.options.some((x) => x.menuItemId === d.id)}>
                                {d.name} · {fmt.money(d.price)}
                                {d.active ? "" : ` (${t("off menu")})`}
                              </option>
                            ))}
                          </Select>
                          {oi === 0 ? (
                            <span className="text-[12px] text-muted">{t("Default")}</span>
                          ) : (
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              value={o.extraPrice}
                              onChange={(e) => setChoice(s.key, o.key, { extraPrice: e.target.value })}
                              placeholder={t("+ Price")}
                              aria-label={t("Extra price")}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => setSlot(s.key, { options: s.options.filter((x) => x.key !== o.key) })}
                            className="grid place-items-center text-faint hover:text-bad disabled:opacity-30"
                            disabled={s.options.length === 1}
                            aria-label={t("Remove dish")}
                          >
                            <X className="size-4" />
                          </button>
                          {dish && !dish.active ? (
                            <p className="col-span-3 -mt-1 text-[12px] text-warn">
                              {t("{name} is off the menu, so it cannot be picked at the till.", { name: dish.name })}
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSlot(s.key, { options: [...s.options, blankChoice()] })}
                    className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-ember-600 hover:underline"
                  >
                    <Plus className="size-3.5" aria-hidden /> {t("Let the guest choose another dish")}
                  </button>
                </div>
              ))}
              {separately > 0 ? (
                <p className="text-[12.5px] text-muted">
                  {t("Bought separately: {amount}", { amount: fmt.money(separately) })}
                  {price > 0 && separately > price ? ` · ${t("Guest saves {amount}", { amount: fmt.money(separately - price) })}` : ""}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-line-strong px-3 py-3 text-center text-[13px] text-muted">
              {t("Not a set meal.")}
            </p>
          )}
        </div>

        <div className="mt-5">
          <h3 className="text-[14px] font-semibold">{isCombo ? t("Extra recipe") : t("Recipe")}</h3>
          <p className="mb-2 text-[12.5px] text-muted">
            {isCombo
              ? t("Anything the set meal uses on top of its dishes, e.g. a takeaway box.")
              : t("Ingredients used for one of this item (one plate, one piece), e.g. 250 g of meat. Deducted from stock on each POS sale or manual usage entry.")}
          </p>
          <IngredientRows
            rows={recipes}
            onChange={setRecipes}
            stock={inventory}
            addLabel={t("Ingredient")}
            emptyText={t("No recipe. Food cost uses the fallback cost.")}
          />
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold">{t("Options")}</h3>
              <p className="text-[12.5px] text-muted">
                {t("Extras and leave-offs the cashier can pick on the POS, e.g. Extra cheese or No onion. Stock follows what is picked.")}
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button type="button" size="sm" variant="secondary" icon={Plus} onClick={() => setModifiers([...modifiers, blankModifier("ADD")])}>
                {t("Add-on")}
              </Button>
              <Button type="button" size="sm" variant="secondary" icon={Minus} onClick={() => setModifiers([...modifiers, blankModifier("REMOVE")])}>
                {t("Leave-off")}
              </Button>
            </div>
          </div>
          {modifiers.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-strong px-3 py-3 text-center text-[13px] text-muted">
              {t("No options. The dish is always made the same way.")}
            </p>
          ) : (
            <div className="space-y-2.5">
              {modifiers.map((m) => {
                const addCost = m.ingredients.reduce((s, d) => s + draftCost(d, stockById.get(d.inventoryItemId)), 0);
                return (
                  <div key={m.key} className="rounded-xl border border-line p-3">
                    <div className="grid grid-cols-[auto_1fr_110px_32px] items-center gap-2">
                      <Badge tone={m.kind === "ADD" ? "accent" : "info"}>{m.kind === "ADD" ? t("Add-on") : t("Leave-off")}</Badge>
                      <Input
                        value={m.name}
                        onChange={(e) => setMod(m.key, { name: e.target.value })}
                        placeholder={m.kind === "ADD" ? t("e.g. Extra cheese") : t("e.g. No onion")}
                        aria-label={t("Option name")}
                        maxLength={60}
                        required
                      />
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={m.price}
                        onChange={(e) => setMod(m.key, { price: e.target.value })}
                        placeholder={t("+ Price")}
                        aria-label={t("Extra price")}
                      />
                      <button
                        type="button"
                        onClick={() => setModifiers(modifiers.filter((x) => x.key !== m.key))}
                        className="grid place-items-center text-faint hover:text-bad"
                        aria-label={t("Remove option")}
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                    {m.kind === "ADD" ? (
                      <div className="mt-2.5">
                        <IngredientRows
                          rows={m.ingredients}
                          onChange={(rows) => setMod(m.key, { ingredients: rows })}
                          stock={inventory}
                          addLabel={t("Ingredient")}
                          emptyText={t("Uses no stock. Only the price is added.")}
                        />
                        {m.ingredients.length ? (
                          <p className="mt-1 text-[12px] text-muted">{t("Adds {amount} to food cost", { amount: fmt.money(addCost) })}</p>
                        ) : null}
                      </div>
                    ) : (
                      <div className="mt-2.5">
                        <p className="mb-1.5 text-[12.5px] text-muted">{t("Leaves off these recipe ingredients:")}</p>
                        {recipes.length === 0 ? (
                          <p className="text-[12.5px] text-faint">{t("Add recipe ingredients first.")}</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {recipes
                              .filter((r) => r.inventoryItemId)
                              .map((r) => {
                                const on = m.removes.includes(r.inventoryItemId);
                                return (
                                  <button
                                    key={r.inventoryItemId}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() =>
                                      setMod(m.key, {
                                        removes: on ? m.removes.filter((x) => x !== r.inventoryItemId) : [...m.removes, r.inventoryItemId],
                                      })
                                    }
                                    className={cn(
                                      "rounded-full border px-2.5 py-1 text-[12.5px]",
                                      on ? "border-ink bg-ink text-on-ink" : "border-line text-ink-2 hover:border-line-strong",
                                    )}
                                  >
                                    {stockById.get(r.inventoryItemId)?.name ?? ""}
                                  </button>
                                );
                              })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3 rounded-xl bg-sunken p-3 text-center">
          <div>
            <p className="text-[12px] text-muted">{t("Food cost")}</p>
            <p className="num font-semibold">{fmt.money(cost)}</p>
          </div>
          <div>
            <p className="text-[12px] text-muted">{t("Profit / portion")}</p>
            <p className="num font-semibold">{fmt.money(price - cost)}</p>
          </div>
          <div>
            <p className="text-[12px] text-muted">{t("Margin")}</p>
            <p className={cn("num font-semibold", margin < 0.6 ? "text-warn" : "text-good")}>{fmt.percent(margin)}</p>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy || invalid}>
            {busy ? t("Saving…") : item ? t("Save changes") : t("Add item")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
