import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { describeChanges } from "./audit-diff";

describe("audit change summaries", () => {
  it("lists only what changed, old → new", () => {
    const before = { amount: new Prisma.Decimal(500), date: new Date("2026-03-01T00:00:00Z"), note: "Rent" };
    const after = { amount: new Prisma.Decimal("500.00"), date: new Date("2026-03-04T00:00:00Z"), note: "Rent" };
    expect(describeChanges(before, after, ["amount", "date", "note"])).toBe("date: 2026-03-01 → 2026-03-04");
  });

  it("names fields in words and shows switches as on/off", () => {
    expect(describeChanges({ storefrontEnabled: false, taxRate: 0.05 }, { storefrontEnabled: true, taxRate: 0.05 }, ["storefrontEnabled", "taxRate"])).toBe(
      "storefront enabled: off → on",
    );
  });

  it("is empty when nothing changed", () => {
    expect(describeChanges({ a: 1 }, { a: 1 }, ["a"])).toBe("");
  });
});
