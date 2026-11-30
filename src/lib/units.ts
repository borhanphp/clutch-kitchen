// Recipe amounts are stored in the stock item's own unit. These helpers let people
// type a recipe in a smaller unit (250 g of a kg item) and convert on save.

export type UnitOption = { label: string; factor: number }; // factor = stock units per 1 of this unit

const FAMILIES: { large: string[]; small: string[]; smallLabel: string; largeLabel: string; ratio: number }[] = [
  {
    large: ["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms"],
    small: ["g", "gm", "gms", "gr", "gram", "grams"],
    largeLabel: "kg",
    smallLabel: "g",
    ratio: 1000,
  },
  {
    large: ["l", "lt", "ltr", "ltrs", "litre", "litres", "liter", "liters"],
    small: ["ml", "mls", "millilitre", "millilitres", "milliliter", "milliliters"],
    largeLabel: "L",
    smallLabel: "ml",
    ratio: 1000,
  },
];

const clean = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

export function unitOptions(stockUnit: string): UnitOption[] {
  const u = stockUnit.trim().toLowerCase();
  for (const f of FAMILIES) {
    if (f.large.includes(u)) return [{ label: stockUnit, factor: 1 }, { label: f.smallLabel, factor: 1 / f.ratio }];
    if (f.small.includes(u)) return [{ label: stockUnit, factor: 1 }, { label: f.largeLabel, factor: f.ratio }];
  }
  return [{ label: stockUnit, factor: 1 }];
}

// The unit that reads most naturally for an amount: 0.25 kg → 250 g, 1500 g stays 1500 g.
export function preferredUnit(stockUnit: string, quantity: number): UnitOption {
  const options = unitOptions(stockUnit);
  const small = options.find((o) => o.factor < 1);
  return small && quantity > 0 && quantity < 1 ? small : options[0];
}

export const toStockUnits = (value: number, option: UnitOption) => clean(value * option.factor);
export const fromStockUnits = (quantity: number, option: UnitOption) => clean(quantity / option.factor);

// "1.25 kg" or "250 g" — for showing recipe amounts.
export function formatAmount(quantity: number, stockUnit: string, format: (n: number, digits?: number) => string) {
  const unit = preferredUnit(stockUnit, Math.abs(quantity));
  return `${format(fromStockUnits(quantity, unit), 3)} ${unit.label}`;
}
