import { describe, expect, it } from "vitest";
import { addNeeds, canMake, grossUp, modifierKey, needsCost, roundNeeds, unitNeeds, type ModifierDef } from "./stock-math";
import { ingredientUsage } from "./usage";

// Burger: 1 bun, 150 g beef, 1 cheese slice, 30 g onion (onion loses 20% when peeled).
const recipe = [
  { inventoryItemId: "bun", quantityUsed: 1 },
  { inventoryItemId: "beef", quantityUsed: 0.15 },
  { inventoryItemId: "cheese", quantityUsed: 1 },
  { inventoryItemId: "onion", quantityUsed: 0.03 },
];
const loss = (id: string) => (id === "onion" ? 20 : 0);
const extraCheese: ModifierDef = { id: "x", kind: "ADD", price: 50, ingredients: [{ inventoryItemId: "cheese", quantity: 1 }] };
const noOnion: ModifierDef = { id: "n", kind: "REMOVE", price: 0, ingredients: [{ inventoryItemId: "onion", quantity: 0 }] };
const bacon: ModifierDef = { id: "b", kind: "ADD", price: 80, ingredients: [{ inventoryItemId: "bacon", quantity: 0.04 }] };

describe("trim loss", () => {
  it("grosses up the usable amount", () => {
    expect(grossUp(0.25, 20)).toBeCloseTo(0.3125);
    expect(grossUp(0.25, 0)).toBe(0.25);
  });

  it("applies to manual usage", () => {
    const used = ingredientUsage([{ inventoryItemId: "onion", quantityUsed: 0.25 }], 5, loss);
    expect(used.get("onion")).toBe(1.5625);
  });
});

describe("what one dish takes", () => {
  it("is the recipe, with trim loss", () => {
    const needs = roundNeeds(unitNeeds(recipe, [], loss));
    expect(Object.fromEntries(needs)).toEqual({ bun: 1, beef: 0.15, cheese: 1, onion: 0.0375 });
  });

  it("adds add-on ingredients and leaves off removed ones", () => {
    const needs = roundNeeds(unitNeeds(recipe, [extraCheese, noOnion, bacon], loss));
    expect(Object.fromEntries(needs)).toEqual({ bun: 1, beef: 0.15, cheese: 2, bacon: 0.04 });
  });

  it("sums a ticket and prices it", () => {
    const total = addNeeds(new Map(), unitNeeds(recipe, [], loss), 3);
    addNeeds(total, unitNeeds(recipe, [extraCheese], loss), 2);
    expect(total.get("cheese")).toBe(7);
    expect(needsCost(unitNeeds(recipe, [], () => 0), (id) => ({ bun: 20, beef: 800, cheese: 15, onion: 60 })[id] ?? 0)).toBeCloseTo(
      20 + 120 + 15 + 1.8,
    );
  });
});

describe("can make", () => {
  const stock: Record<string, number> = { bun: 10, beef: 1, cheese: 4, onion: 5, bacon: 0 };
  const have = (id: string) => stock[id] ?? 0;

  it("is limited by the scarcest ingredient", () => {
    expect(canMake(unitNeeds(recipe, [], loss), have)).toBe(4); // cheese: 4 slices
    expect(canMake(unitNeeds(recipe, [extraCheese], loss), have)).toBe(2);
  });

  it("handles exact amounts without float trouble", () => {
    // 1 kg beef / 0.15 kg = 6.67 → 6; 0.3 / 0.1 must give 3, not 2.
    expect(canMake(new Map([["beef", 0.15]]), have)).toBe(6);
    expect(canMake(new Map([["x", 0.1]]), () => 0.3)).toBe(3);
  });

  it("is zero when an add-on is out and null when nothing is tracked", () => {
    expect(canMake(unitNeeds(recipe, [bacon], loss), have)).toBe(0);
    expect(canMake(new Map(), have)).toBeNull();
    expect(canMake(new Map([["bun", 1]]), () => -2)).toBe(0);
  });
});

it("keys option sets regardless of order", () => {
  expect(modifierKey(["b", "a"])).toBe(modifierKey(["a", "b"]));
  expect(modifierKey([])).toBe("");
});
