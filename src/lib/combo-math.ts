// Set meals (combos), shared by the server and the POS screen. A set meal is a menu item whose
// slots are filled by other dishes; its stock is the dishes' recipes, times each slot's quantity.

import type { RecipeLine } from "@/lib/stock-math";

export type ComboOptionDef = {
  menuItemId: string;
  name: string;
  extraPrice: number;
  // On sale right now (not taken off the menu or archived).
  available: boolean;
};
export type ComboSlotDef = { id: string; name: string; quantity: number; options: ComboOptionDef[] };
export type ComboChoice = { slotId: string; menuItemId: string };
export type ComboPick = { slot: ComboSlotDef; option: ComboOptionDef };

/** The dish in each slot: the one picked, else the first available one. Null where a slot cannot be filled. */
export function resolvePicks(slots: ComboSlotDef[], choices: ComboChoice[]): (ComboPick | null)[] {
  return slots.map((slot) => {
    const chosen = choices.find((c) => c.slotId === slot.id);
    const option = chosen
      ? slot.options.find((o) => o.menuItemId === chosen.menuItemId && o.available)
      : slot.options.find((o) => o.available);
    return option ? { slot, option } : null;
  });
}

/** The default meal: the first available dish in every slot. */
export function defaultChoices(slots: ComboSlotDef[]): ComboChoice[] {
  return resolvePicks(slots, []).flatMap((p) => (p ? [{ slotId: p.slot.id, menuItemId: p.option.menuItemId }] : []));
}

/** Every slot has something available, so the meal can be sold. */
export const comboSellable = (slots: ComboSlotDef[]) => slots.every((s) => s.options.some((o) => o.available));

/** Whether the cashier has anything to pick (more than one dish in some slot). */
export const comboHasChoices = (slots: ComboSlotDef[]) => slots.some((s) => s.options.length > 1);

/** A stable key for the dishes picked, so identical meals merge on a ticket. */
export const choiceKey = (choices: ComboChoice[]) =>
  choices
    .map((c) => `${c.slotId}:${c.menuItemId}`)
    .sort()
    .join("|");

export const picksExtra = (picks: ComboPick[]) => picks.reduce((s, p) => s + p.option.extraPrice, 0);

/** The meal's own recipe plus each dish's recipe times its slot quantity (same ingredients add up). */
export function comboRecipe(own: RecipeLine[], picks: ComboPick[], recipeOf: (menuItemId: string) => RecipeLine[]): RecipeLine[] {
  return [
    ...own,
    ...picks.flatMap((p) =>
      recipeOf(p.option.menuItemId).map((r) => ({ inventoryItemId: r.inventoryItemId, quantityUsed: r.quantityUsed * p.slot.quantity })),
    ),
  ];
}

/** Short contents line, e.g. "2× Burger · Fries · Coke". */
export const picksLabel = (picks: { name: string; quantity: number }[]) =>
  picks.map((p) => (p.quantity > 1 ? `${p.quantity}× ${p.name}` : p.name)).join(" · ");
