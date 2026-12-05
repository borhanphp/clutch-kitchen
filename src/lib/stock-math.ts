// Pure stock arithmetic shared by the server (orders, manual usage, prep) and the POS screen.
// Everything here is in each stock item's own unit (kg, L, pcs).

export type RecipeLine = { inventoryItemId: string; quantityUsed: number };
export type ModifierKind = "ADD" | "REMOVE";
export type ModifierDef = {
  id: string;
  kind: ModifierKind;
  price: number;
  // ADD: extra amount used per dish. REMOVE: recipe ingredients left off (quantity ignored).
  ingredients: { inventoryItemId: string; quantity: number }[];
};

const EPS = 1e-9;
export const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Recipes hold the usable amount; trimming loss means more has to leave stock. 250 g at 20% loss = 312.5 g. */
export function grossUp(net: number, lossPercent: number) {
  if (!(lossPercent > 0)) return net;
  return net / (1 - Math.min(lossPercent, 95) / 100);
}

/**
 * Stock taken by ONE dish: its recipe, minus ingredients a REMOVE option leaves off,
 * plus what ADD options put on, each grossed up for trimming loss.
 */
export function unitNeeds(
  recipe: RecipeLine[],
  modifiers: ModifierDef[],
  lossOf: (inventoryItemId: string) => number,
): Map<string, number> {
  const removed = new Set(
    modifiers.filter((m) => m.kind === "REMOVE").flatMap((m) => m.ingredients.map((i) => i.inventoryItemId)),
  );
  const net = new Map<string, number>();
  for (const r of recipe) {
    if (removed.has(r.inventoryItemId)) continue;
    net.set(r.inventoryItemId, (net.get(r.inventoryItemId) ?? 0) + r.quantityUsed);
  }
  for (const m of modifiers) {
    if (m.kind !== "ADD") continue;
    for (const i of m.ingredients) {
      if (i.quantity > 0) net.set(i.inventoryItemId, (net.get(i.inventoryItemId) ?? 0) + i.quantity);
    }
  }
  const gross = new Map<string, number>();
  for (const [id, q] of net) gross.set(id, grossUp(q, lossOf(id)));
  return gross;
}

/** Adds `times` × needs into a running total (mutates and returns `into`). */
export function addNeeds(into: Map<string, number>, needs: Map<string, number>, times = 1) {
  for (const [id, q] of needs) into.set(id, (into.get(id) ?? 0) + q * times);
  return into;
}

export function roundNeeds(needs: Map<string, number>) {
  return new Map([...needs].map(([id, q]) => [id, round4(q)] as const));
}

/**
 * How many dishes the available stock can still make, or null when the dish uses no tracked stock.
 * `available` should already have anything reserved (e.g. the open ticket) taken off.
 */
export function canMake(needs: Map<string, number>, available: (inventoryItemId: string) => number): number | null {
  let best: number | null = null;
  for (const [id, q] of needs) {
    if (!(q > 0)) continue;
    const have = available(id);
    const n = have <= EPS ? 0 : Math.floor(have / q + EPS);
    best = best === null ? n : Math.min(best, n);
  }
  return best;
}

/** Cost of the stock a dish takes, at each item's current unit cost. */
export function needsCost(needs: Map<string, number>, costOf: (inventoryItemId: string) => number) {
  let total = 0;
  for (const [id, q] of needs) total += q * costOf(id);
  return total;
}

/** A stable key for a set of options, so identical dishes merge on a ticket. */
export const modifierKey = (ids: string[]) => [...ids].sort().join("|");
