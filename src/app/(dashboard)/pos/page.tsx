import { requireCapability } from "@/lib/session";
import { getMyShift } from "@/lib/shifts";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { getSettings } from "@/lib/settings";
import { getFloor, getOpenTabs } from "@/lib/tables";
import { PosClient } from "./pos-client";
import { titled } from "@/lib/i18n-server";
import { comboSellable, type ComboSlotDef } from "@/lib/combo-math";
import { enabledSpecials } from "@/lib/specials";
import { availableIn, branchOverrides, priceIn } from "@/lib/branch-menu";

export const generateMetadata = titled("Point of sale");

export const dynamic = "force-dynamic";

export default async function PosPage({ searchParams }: { searchParams: Promise<{ order?: string; table?: string }> }) {
  const session = await requireCapability("pos");
  const sp = await searchParams;
  const branchId = await currentBranchId();
  const [settings, tables, openTabs, shift, specials, overrides] = await Promise.all([
    getSettings(),
    getFloor(),
    getOpenTabs(),
    getMyShift(session.user.id),
    enabledSpecials(branchId),
    branchOverrides(branchId),
  ]);
  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      items: {
        where: { active: true, archived: false },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          price: true,
          categoryId: true,
          description: true,
          recipes: { select: { inventoryItemId: true, quantityUsed: true } },
          modifiers: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              name: true,
              kind: true,
              price: true,
              ingredients: { select: { inventoryItemId: true, quantity: true } },
            },
          },
          comboSlots: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              name: true,
              quantity: true,
              options: {
                orderBy: { sortOrder: "asc" },
                select: {
                  menuItemId: true,
                  extraPrice: true,
                  menuItem: {
                    select: {
                      name: true,
                      active: true,
                      archived: true,
                      recipes: { select: { inventoryItemId: true, quantityUsed: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  // Set meals: the dishes in each part, and those dishes' recipes for stock checks.
  const slotsOf = (i: (typeof categories)[number]["items"][number]): ComboSlotDef[] =>
    i.comboSlots.map((s) => ({
      id: s.id,
      name: s.name,
      quantity: s.quantity,
      options: s.options.map((o) => ({
        menuItemId: o.menuItemId,
        name: o.menuItem.name,
        extraPrice: Number(o.extraPrice),
        available: o.menuItem.active && !o.menuItem.archived && availableIn(overrides.get(o.menuItemId)),
      })),
    }));
  const dishRecipes = Object.fromEntries(
    categories.flatMap((c) =>
      c.items.flatMap((i) =>
        i.comboSlots.flatMap((s) =>
          s.options.map((o) => [
            o.menuItemId,
            o.menuItem.recipes.map((r) => ({ inventoryItemId: r.inventoryItemId, quantityUsed: Number(r.quantityUsed) })),
          ]),
        ),
      ),
    ),
  );

  // Live stock only matters when sales deduct it; in manual-counting mode the POS never blocks.
  const stockIds = [
    ...new Set(
      categories.flatMap((c) =>
        c.items.flatMap((i) => [
          ...i.recipes.map((r) => r.inventoryItemId),
          ...i.modifiers.flatMap((m) => m.ingredients.map((x) => x.inventoryItemId)),
          ...i.comboSlots.flatMap((s) => s.options.flatMap((o) => o.menuItem.recipes.map((r) => r.inventoryItemId))),
        ]),
      ),
    ),
  ];
  const stock =
    settings.stockDeductionMode === "POS" && stockIds.length
      ? (
          await prisma.inventoryItem.findMany({
            where: { id: { in: stockIds } },
            select: { id: true, trimLossPercent: true, ...withStock(branchId) },
          })
        ).map(flattenStock)
      : null;

  return (
    <PosClient
      initialOrderId={sp.order ?? null}
      initialTableId={sp.table ?? null}
      tables={tables}
      openTabs={openTabs}
      allowNegative={settings.allowNegativeStock}
      shift={shift ? { id: shift.id, openedAt: shift.openedAt, orders: shift.orders } : null}
      requireShift={settings.requireShift}
      loyalty={{
        enabled: settings.loyaltyEnabled,
        spendPerPoint: settings.loyaltySpendPerPoint,
        pointValue: settings.loyaltyPointValue,
        minRedeem: settings.loyaltyMinRedeem,
      }}
      stock={
        stock
          ? Object.fromEntries(stock.map((s) => [s.id, { quantity: Number(s.quantity), loss: Number(s.trimLossPercent) }]))
          : null
      }
      dishRecipes={dishRecipes}
      specials={specials}
      categories={categories
        .map((c) => ({ ...c, items: c.items.filter((i) => availableIn(overrides.get(i.id)) && comboSellable(slotsOf(i))) }))
        .filter((c) => c.items.length > 0)
        .map((c) => ({
          id: c.id,
          name: c.name,
          items: c.items.map((i) => ({
            slots: slotsOf(i),
            categoryId: i.categoryId,
            id: i.id,
            name: i.name,
            description: i.description,
            price: priceIn(Number(i.price), overrides.get(i.id)),
            recipe: i.recipes.map((r) => ({ inventoryItemId: r.inventoryItemId, quantityUsed: Number(r.quantityUsed) })),
            modifiers: i.modifiers.map((m) => ({
              id: m.id,
              name: m.name,
              kind: m.kind,
              price: Number(m.price),
              ingredients: m.ingredients.map((x) => ({ inventoryItemId: x.inventoryItemId, quantity: Number(x.quantity) })),
            })),
          })),
        }))}
    />
  );
}
