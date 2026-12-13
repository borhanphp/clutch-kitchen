import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";

export const tableSchema = z.object({
  name: z.string().trim().min(1, "Give the table a name").max(20),
  seats: z.number().int().min(1).max(100).optional(),
  area: z.string().trim().max(40).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});

/** The current branch's active tables with the open tab on each (if any), for the floor plan and the POS. */
export async function getFloor() {
  const tables = await prisma.diningTable.findMany({
    where: { branchId: await currentBranchId(), active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      orders: {
        where: { status: "OPEN" },
        take: 1,
        select: {
          id: true,
          orderNumber: true,
          total: true,
          createdAt: true,
          items: { where: { voidedAt: null }, select: { quantity: true, kitchenStatus: true } },
        },
      },
    },
  });
  return tables.map((t) => {
    const tab = t.orders[0];
    return {
      id: t.id,
      name: t.name,
      seats: t.seats,
      area: t.area,
      sortOrder: t.sortOrder,
      tab: tab
        ? {
            id: tab.id,
            orderNumber: tab.orderNumber,
            total: Number(tab.total),
            openedAt: tab.createdAt.toISOString(),
            items: tab.items.reduce((s, i) => s + i.quantity, 0),
            ready: tab.items.some((i) => i.kitchenStatus === "READY"),
            cooking: tab.items.some((i) => i.kitchenStatus === "NEW" || i.kitchenStatus === "PREPARING"),
          }
        : null,
    };
  });
}

export type FloorTable = Awaited<ReturnType<typeof getFloor>>[number];

/** Every open tab in the current branch with its lines, for continuing a tab on the POS. */
export async function getOpenTabs() {
  const orders = await prisma.order.findMany({
    // Accepted online orders are paid here too (cash on delivery or at pickup).
    where: { branchId: await currentBranchId(), status: "OPEN", OR: [{ source: "POS" }, { acceptedAt: { not: null } }] },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      orderNumber: true,
      orderType: true,
      tableId: true,
      tableNumber: true,
      note: true,
      total: true,
      deliveryFee: true,
      source: true,
      contactName: true,
      createdAt: true,
      customer: { select: { id: true, name: true, phone: true, points: true } },
      items: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          quantity: true,
          unitPrice: true,
          lineTotal: true,
          note: true,
          round: true,
          kitchenStatus: true,
          voidedAt: true,
          modifiers: { select: { name: true } },
          components: { orderBy: { sortOrder: "asc" }, select: { name: true, quantity: true } },
        },
      },
    },
  });
  return orders.map((o) => ({
    ...o,
    total: Number(o.total),
    deliveryFee: Number(o.deliveryFee),
    createdAt: o.createdAt.toISOString(),
    items: o.items.map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      lineTotal: Number(i.lineTotal),
      note: i.note,
      round: i.round,
      kitchenStatus: i.kitchenStatus,
      voided: !!i.voidedAt,
      modifierNames: i.modifiers.map((m) => m.name),
      components: i.components,
    })),
  }));
}

export type OpenTab = Awaited<ReturnType<typeof getOpenTabs>>[number];
