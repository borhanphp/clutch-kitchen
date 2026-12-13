import { describe, expect, it } from "vitest";
import { duplicateMessage } from "./db-errors";

describe("duplicate messages", () => {
  it("names the thing in staff's words, never the database fields", () => {
    expect(duplicateMessage({ modelName: "DiningTable", target: ["branchId", "name"] })).toBe("There is already a table with this name.");
    expect(duplicateMessage({ modelName: "User", target: ["organizationId", "phoneKey"] })).toBe("Another staff account already uses this phone number.");
    expect(duplicateMessage({ modelName: "RecipeIngredient", target: ["menuItemId", "inventoryItemId"] })).toBe(
      "An ingredient is listed twice. Combine the two lines into one.",
    );
  });

  it("understands an index name in place of the field list", () => {
    expect(duplicateMessage({ target: "Supplier_organizationId_name_key" })).toBe("There is already a supplier with this name.");
  });

  it("falls back to a plain sentence", () => {
    expect(duplicateMessage(undefined)).toBe("This is already saved. Use a different name.");
    expect(duplicateMessage({ modelName: "Something", target: ["a", "b"] })).not.toMatch(/a, b|record/i);
  });
});
