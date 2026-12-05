import { describe, expect, it } from "vitest";
import { choiceKey, comboRecipe, comboSellable, defaultChoices, picksExtra, picksLabel, resolvePicks, type ComboSlotDef } from "./combo-math";
import { unitNeeds } from "./stock-math";

const slots: ComboSlotDef[] = [
  { id: "main", name: "Main", quantity: 1, options: [{ menuItemId: "burger", name: "Burger", extraPrice: 0, available: true }] },
  {
    id: "drink",
    name: "Drink",
    quantity: 2,
    options: [
      { menuItemId: "coke", name: "Coke", extraPrice: 0, available: false },
      { menuItemId: "sprite", name: "Sprite", extraPrice: 0, available: true },
      { menuItemId: "shake", name: "Shake", extraPrice: 40, available: true },
    ],
  },
];

describe("set meals", () => {
  it("defaults to the first available dish in each part", () => {
    expect(defaultChoices(slots)).toEqual([
      { slotId: "main", menuItemId: "burger" },
      { slotId: "drink", menuItemId: "sprite" },
    ]);
  });

  it("uses the dish picked, and refuses one that is off the menu", () => {
    const picks = resolvePicks(slots, [{ slotId: "drink", menuItemId: "shake" }]);
    expect(picks.map((p) => p?.option.menuItemId)).toEqual(["burger", "shake"]);
    expect(picksExtra(picks.filter((p) => p !== null))).toBe(40);
    expect(resolvePicks(slots, [{ slotId: "drink", menuItemId: "coke" }])[1]).toBeNull();
  });

  it("cannot be sold when a part has nothing available", () => {
    expect(comboSellable(slots)).toBe(true);
    expect(comboSellable([{ ...slots[0], options: [{ ...slots[0].options[0], available: false }] }])).toBe(false);
  });

  it("takes each dish's recipe times its part quantity, adding shared ingredients", () => {
    const recipes: Record<string, { inventoryItemId: string; quantityUsed: number }[]> = {
      burger: [
        { inventoryItemId: "bun", quantityUsed: 1 },
        { inventoryItemId: "ice", quantityUsed: 0.1 },
      ],
      sprite: [{ inventoryItemId: "ice", quantityUsed: 0.2 }],
    };
    const picks = resolvePicks(slots, []).filter((p) => p !== null);
    const recipe = comboRecipe([{ inventoryItemId: "box", quantityUsed: 1 }], picks, (id) => recipes[id] ?? []);
    const needs = unitNeeds(recipe, [], () => 0);
    expect(needs.get("box")).toBe(1);
    expect(needs.get("bun")).toBe(1);
    expect(needs.get("ice")).toBeCloseTo(0.5);
  });

  it("labels contents and keys picks regardless of order", () => {
    expect(picksLabel([{ name: "Burger", quantity: 1 }, { name: "Sprite", quantity: 2 }])).toBe("Burger · 2× Sprite");
    expect(choiceKey([{ slotId: "b", menuItemId: "x" }, { slotId: "a", menuItemId: "y" }])).toBe(
      choiceKey([{ slotId: "a", menuItemId: "y" }, { slotId: "b", menuItemId: "x" }]),
    );
  });
});
