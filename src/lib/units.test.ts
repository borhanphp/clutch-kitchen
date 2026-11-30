import { describe, expect, it } from "vitest";
import { formatAmount, fromStockUnits, preferredUnit, toStockUnits, unitOptions } from "./units";

const n = (v: number) => String(v);

describe("recipe units", () => {
  it("lets a kg stock item be entered in grams", () => {
    const g = unitOptions("kg").find((o) => o.label === "g")!;
    expect(toStockUnits(250, g)).toBe(0.25);
    expect(fromStockUnits(0.25, g)).toBe(250);
  });

  it("offers litres and millilitres both ways", () => {
    expect(unitOptions("L").map((o) => o.label)).toEqual(["L", "ml"]);
    expect(unitOptions("ml").map((o) => o.label)).toEqual(["ml", "L"]);
  });

  it("keeps unknown units as-is", () => {
    expect(unitOptions("pcs")).toEqual([{ label: "pcs", factor: 1 }]);
  });

  it("shows small amounts in the smaller unit", () => {
    expect(preferredUnit("kg", 0.25).label).toBe("g");
    expect(preferredUnit("kg", 1.25).label).toBe("kg");
    expect(formatAmount(0.25, "kg", n)).toBe("250 g");
    expect(formatAmount(1.25, "kg", n)).toBe("1.25 kg");
  });
});
