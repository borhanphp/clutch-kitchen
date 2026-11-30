import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { MenuClient } from "./menu-client";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Menu");

export default async function MenuPage() {
  const session = await requireCapability("menu:view");
  const canEdit = can(session.user.role, "menu:edit");
  const [categories, inventory] = await Promise.all([
    prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        items: {
          where: canEdit ? {} : { archived: false },
          orderBy: { name: "asc" },
          include: { recipes: true, _count: { select: { orderItems: true } } },
        },
      },
    }),
    canEdit
      ? prisma.inventoryItem.findMany({ where: { archived: false }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
  ]);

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
        })),
      }))}
      inventory={inventory.map((i) => ({
        id: i.id,
        name: i.name,
        unit: i.unit,
        unitCost: Number(i.unitCost),
      }))}
    />
  );
}
