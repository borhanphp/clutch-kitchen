import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { can } from "@/lib/permissions";
import { MenuClient } from "./menu-client";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Menu");

export default async function MenuPage() {
  const session = await requireCapability("menu:view");
  const canEdit = can(session.user.role, "menu:edit");
  const branchId = await currentBranchId();
  const [categories, stockedInventory] = await Promise.all([
    prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        items: {
          where: canEdit ? {} : { archived: false },
          orderBy: { name: "asc" },
          include: {
            recipes: true,
            modifiers: { orderBy: { sortOrder: "asc" }, include: { ingredients: true } },
            comboSlots: { orderBy: { sortOrder: "asc" }, include: { options: { orderBy: { sortOrder: "asc" } } } },
            inCombos: { select: { slot: { select: { combo: { select: { name: true, archived: true } } } } } },
            _count: { select: { orderItems: true } },
            branches: { select: { branchId: true, available: true, price: true } },
          },
        },
      },
    }),
    canEdit
      ? prisma.inventoryItem.findMany({ where: { archived: false }, orderBy: { name: "asc" }, include: withStock(branchId) })
      : null,
  ]);
  // Recipe costs use the current branch's average cost of each ingredient.
  const inventory = (stockedInventory ?? []).map(flattenStock);

  return (
    <MenuClient
      canEdit={canEdit}
      categories={categories.map((c) => ({
        id: c.id,
        name: c.name,
        sortOrder: c.sortOrder,
        items: c.items.map((i) => ({
          id: i.id,
          name: i.name,
          description: i.description,
          price: Number(i.price),
          cost: i.cost != null ? Number(i.cost) : null,
          active: i.active,
          archived: i.archived,
          sold: i._count.orderItems > 0,
          categoryId: c.id,
          recipes: i.recipes.map((r) => ({
            inventoryItemId: r.inventoryItemId,
            quantityUsed: Number(r.quantityUsed),
          })),
          modifiers: i.modifiers.map((m) => ({
            id: m.id,
            name: m.name,
            kind: m.kind,
            price: Number(m.price),
            ingredients: m.ingredients.map((x) => ({ inventoryItemId: x.inventoryItemId, quantity: Number(x.quantity) })),
          })),
          comboSlots: i.comboSlots.map((s) => ({
            id: s.id,
            name: s.name,
            quantity: s.quantity,
            options: s.options.map((o) => ({ menuItemId: o.menuItemId, extraPrice: Number(o.extraPrice) })),
          })),
          branches: i.branches.map((b) => ({ branchId: b.branchId, available: b.available, price: b.price == null ? null : Number(b.price) })),
          partOf: [...new Set(i.inCombos.filter((o) => !o.slot.combo.archived).map((o) => o.slot.combo.name))],
        })),
      }))}
      inventory={inventory.map((i) => ({
        id: i.id,
        name: i.name,
        unit: i.unit,
        unitCost: Number(i.unitCost),
        trimLossPercent: Number(i.trimLossPercent),
        isPrep: i.isPrep,
      }))}
    />
  );
}
