/**
 * What to tell staff when a save clashes with a unique rule in the database, in their words: never the
 * table and column names ("A record with this branchId, name already exists").
 */
export function duplicateMessage(meta: Record<string, unknown> | undefined): string {
  const model = typeof meta?.modelName === "string" ? meta.modelName : "";
  const raw = meta?.target;
  // The target is a list of fields, or with some drivers the index name (DiningTable_branchId_name_key).
  const target = Array.isArray(raw) ? raw.join(",") : typeof raw === "string" ? raw : "";
  const is = (m: string) => model === m || target.startsWith(`${m}_`);
  const on = (field: string) => target.includes(field);

  if (is("DiningTable")) return "There is already a table with this name.";
  if (is("Category")) return "There is already a category with this name.";
  if (is("MenuItem")) return "This category already has a dish with this name.";
  if (is("Supplier")) return "There is already a supplier with this name.";
  if (is("InventoryItem")) return "There is already an ingredient with this name.";
  if (is("Customer")) return "There is already a customer with this phone number.";
  if (is("Branch")) return "Another branch already uses this code.";
  if (is("Domain")) return "This domain is already added to a restaurant.";
  if (is("User")) {
    if (on("email")) return "Another staff account already uses this email.";
    if (on("phone")) return "Another staff account already uses this phone number.";
    if (on("username")) return "Another staff account already uses this username.";
  }
  if (["RecipeIngredient", "PrepIngredient", "ModifierIngredient", "PurchaseOrderLine", "StockCountLine"].some(is)) {
    return "An ingredient is listed twice. Combine the two lines into one.";
  }
  if (is("ComboOption")) return "A dish is listed twice in the same part of the set meal.";
  if (["Order", "PurchaseOrder", "StockTransfer", "Invoice"].some(is)) {
    return "Someone else saved at the same moment. Please try again.";
  }
  return "This is already saved. Use a different name.";
}
