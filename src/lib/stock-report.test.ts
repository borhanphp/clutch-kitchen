import { describe, expect, it } from "vitest";
import { buildStockRows, type StockItemInput } from "./stock-report";
import { ingredientUsage } from "./usage";

const meat: StockItemInput = {
  id: "meat",
  name: "Meat",
  unit: "kg",
  quantity: 8.75,
  unitCost: 700,
  reorderLevel: 2,
  archived: false,
};

describe("manual usage", () => {
  it("multiplies the recipe by the quantity", () => {
    const used = ingredientUsage([{ inventoryItemId: "meat", quantityUsed: 0.25 }], 5);
    expect(used.get("meat")).toBe(1.25);
  });
});

describe("stock report", () => {
  it("bought 10 kg, sold 5 at 250 g → 8.75 kg left", () => {
    const [row] = buildStockRows([meat], new Map(), new Map([["meat", { PURCHASE: 10, SALE: -1.25 }]]));
    expect(row).toMatchObject({ opening: 0, purchased: 10, posUsed: 1.25, manualUsed: 0, closing: 8.75 });
    expect(row.closingValue).toBe(6125);
  });

  it("separates manual usage and backs out later movements", () => {
    // Today 7.5 kg on hand; after the range, 2 more (0.5 kg) were entered manually.
    const [row] = buildStockRows(
      [{ ...meat, quantity: 7.5 }],
      new Map([["meat", -0.5]]),
      new Map([["meat", { PURCHASE: 10, USAGE: -1.75, WASTE: -0.25 }]]),
    );
    expect(row).toMatchObject({ opening: 0, manualUsed: 1.75, wasted: 0.25, closing: 8 });
    expect(row.opening + row.purchased - row.manualUsed - row.wasted).toBe(row.closing);
  });

  it("nets transfers in and out between branches", () => {
    const [row] = buildStockRows(
      [{ ...meat, quantity: 6 }],
      new Map(),
      new Map([["meat", { PURCHASE: 10, TRANSFER_OUT: -5, TRANSFER_IN: 1 }]]),
    );
    expect(row).toMatchObject({ opening: 0, purchased: 10, transferred: -4, closing: 6 });
  });

  it("hides archived items with no stock or activity", () => {
    expect(buildStockRows([{ ...meat, quantity: 0, archived: true }], new Map(), new Map())).toEqual([]);
  });
});
