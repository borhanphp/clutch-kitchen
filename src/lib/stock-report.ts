import type { MovementType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { flattenStock, round4, withStock } from "@/lib/inventory";
import { currentBranchId } from "@/lib/branch";
import { round2 } from "@/lib/pricing";
import type { ResolvedRange } from "@/lib/dates";

export type StockItemInput = {
  id: string;
  name: string;
  unit: string;
  quantity: number; // on hand right now
  unitCost: number;
  reorderLevel: number;
  archived: boolean;
};

export type StockRow = StockItemInput & {
  opening: number;
  purchased: number;
  posUsed: number;
  manualUsed: number;
  voidReturned: number;
  wasted: number;
  adjusted: number;
  // Prep batches: made (prep items) minus used as ingredients (raw items). Net, signed.
  prep: number;
  // Stock transfers between branches: received minus sent. Net, signed.
  transferred: number;
  // Stock-take corrections: counted minus expected. Negative is unexplained loss.
  countVariance: number;
  closing: number;
  closingValue: number;
};

/**
 * Rebuilds opening and closing stock from the movement ledger, working back from today's level:
 *   closing = on hand now − movements after the range
 *   opening = closing − movements inside the range
 * Usage quantities (POS, manual usage, waste) are returned as positive amounts used.
 */
export function buildStockRows(
  items: StockItemInput[],
  afterRange: Map<string, number>,
  inRange: Map<string, Partial<Record<MovementType, number>>>,
): StockRow[] {
  return items
    .map((item) => {
      const t = inRange.get(item.id) ?? {};
      const net = Object.values(t).reduce((s, q) => s + (q ?? 0), 0);
      const closing = round4(item.quantity - (afterRange.get(item.id) ?? 0));
      const opening = round4(closing - net);
      // Usage is stored as negative movements; report it as a positive amount used (never -0).
      const used = (q?: number) => (q ? round4(-q) : 0);
      return {
        ...item,
        opening,
        purchased: round4(t.PURCHASE ?? 0),
        posUsed: used(t.SALE),
        manualUsed: used(t.USAGE),
        voidReturned: round4(t.VOID_RETURN ?? 0),
        wasted: used(t.WASTE),
        adjusted: round4(t.ADJUSTMENT ?? 0),
        prep: round4((t.PREP_IN ?? 0) + (t.PREP_OUT ?? 0)),
        transferred: round4((t.TRANSFER_IN ?? 0) + (t.TRANSFER_OUT ?? 0)),
        countVariance: round4(t.COUNT ?? 0),
        closing,
        closingValue: round2(Math.max(closing, 0) * item.unitCost),
      };
    })
    .filter((r) => !r.archived || r.opening !== 0 || r.closing !== 0 || inRange.has(r.id));
}

export type StockReport = Awaited<ReturnType<typeof getStockReport>>;

/** Stock movement and usage of one branch (the working branch by default) over a date range. */
export async function getStockReport(range: ResolvedRange, branch?: string) {
  const window = { gte: range.start, lte: range.end };
  const branchId = branch ?? (await currentBranchId());
  const [stocked, after, inside, posSold, manualLogs, recipeItems, inMeals] = await Promise.all([
    prisma.inventoryItem.findMany({ orderBy: { name: "asc" }, include: withStock(branchId) }),
    prisma.stockMovement.groupBy({
      by: ["inventoryItemId"],
      where: { branchId, createdAt: { gt: range.end } },
      _sum: { quantity: true },
    }),
    prisma.stockMovement.groupBy({
      by: ["inventoryItemId", "type"],
      where: { branchId, createdAt: window },
      _sum: { quantity: true },
    }),
    prisma.orderItem.groupBy({
      by: ["menuItemId"],
      // Stock leaves when food is sent, so open tabs count too; cancelled lines gave theirs back.
      where: {
        voidedAt: null,
        order: { branchId, status: { in: ["COMPLETED", "OPEN"] }, createdAt: window },
        menuItem: { recipes: { some: {} } },
      },
      _sum: { quantity: true },
    }),
    prisma.usageLog.findMany({
      where: { branchId, reversedAt: null, createdAt: window },
      select: { menuItemId: true, name: true, quantity: true },
    }),
    prisma.menuItem.findMany({ where: { recipes: { some: {} } }, select: { id: true, name: true } }),
    // Dishes sold inside set meals take their own recipe's stock.
    prisma.orderItemComponent.findMany({
      where: {
        menuItem: { recipes: { some: {} } },
        orderItem: { voidedAt: null, order: { branchId, status: { in: ["COMPLETED", "OPEN"] }, createdAt: window } },
      },
      select: { menuItemId: true, name: true, quantity: true, orderItem: { select: { quantity: true } } },
    }),
  ]);

  const items = stocked.map(flattenStock);
  const afterRange = new Map(after.map((a) => [a.inventoryItemId, Number(a._sum.quantity ?? 0)]));
  const inRange = new Map<string, Partial<Record<MovementType, number>>>();
  for (const g of inside) {
    const t = inRange.get(g.inventoryItemId) ?? {};
    t[g.type] = (t[g.type] ?? 0) + Number(g._sum.quantity ?? 0);
    inRange.set(g.inventoryItemId, t);
  }

  const rows = buildStockRows(
    items.map((i) => ({
      id: i.id,
      name: i.name,
      unit: i.unit,
      quantity: Number(i.quantity),
      unitCost: Number(i.unitCost),
      reorderLevel: Number(i.reorderLevel),
      archived: i.archived,
    })),
    afterRange,
    inRange,
  );

  const names = new Map(recipeItems.map((m) => [m.id, m.name]));
  const menuUsage = new Map<string, { name: string; pos: number; manual: number }>();
  for (const p of posSold) {
    menuUsage.set(p.menuItemId, { name: names.get(p.menuItemId) ?? "Unknown item", pos: p._sum.quantity ?? 0, manual: 0 });
  }
  for (const c of inMeals) {
    const key = c.menuItemId!;
    const row = menuUsage.get(key) ?? { name: names.get(key) ?? c.name, pos: 0, manual: 0 };
    row.pos += c.quantity * c.orderItem.quantity;
    menuUsage.set(key, row);
  }
  for (const l of manualLogs) {
    const key = l.menuItemId ?? `deleted:${l.name}`;
    const row = menuUsage.get(key) ?? { name: l.name, pos: 0, manual: 0 };
    row.manual += l.quantity;
    menuUsage.set(key, row);
  }

  return {
    range: { fromYmd: range.fromYmd, toYmd: range.toYmd, period: range.period },
    rows,
    totals: {
      closingValue: round2(rows.reduce((s, r) => s + r.closingValue, 0)),
      purchasedValue: round2(rows.reduce((s, r) => s + r.purchased * r.unitCost, 0)),
      usedValue: round2(rows.reduce((s, r) => s + (r.posUsed + r.manualUsed) * r.unitCost, 0)),
      wasteValue: round2(rows.reduce((s, r) => s + r.wasted * r.unitCost, 0)),
      countVarianceValue: round2(rows.reduce((s, r) => s + r.countVariance * r.unitCost, 0)),
      lowCount: rows.filter((r) => !r.archived && r.closing <= r.reorderLevel).length,
    },
    menuItems: [...menuUsage.values()].sort((a, b) => b.pos + b.manual - (a.pos + a.manual)),
  };
}
