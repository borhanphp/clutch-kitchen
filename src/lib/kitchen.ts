import type { KitchenStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";

const ORDER: KitchenStatus[] = ["NEW", "PREPARING", "READY", "SERVED"];

/**
 * Kitchen tickets: one per round sent to the kitchen. A paid order is a single round; an open tab
 * gets a new round each time more food is sent. Cancelled lines stay on an active ticket, struck through.
 * Refunded units come off a line (2 biryani with 1 refunded shows 1): the kitchen must not cook them.
 */
export async function getKitchenTickets(since: Date) {
  // Each branch's kitchen sees only its own tickets.
  const orders = await prisma.order.findMany({
    where: {
      branchId: await currentBranchId(),
      status: { in: ["COMPLETED", "OPEN"] },
      // Online orders reach the kitchen once staff accept them.
      OR: [{ source: "POS" }, { acceptedAt: { not: null } }],
      createdAt: { gte: since },
      items: { some: { voidedAt: null, kitchenStatus: { not: "SERVED" } } },
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      orderNumber: true,
      orderType: true,
      tableNumber: true,
      note: true,
      items: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          quantity: true,
          refundedQuantity: true,
          note: true,
          round: true,
          kitchenStatus: true,
          createdAt: true,
          voidedAt: true,
          modifiers: { select: { name: true, kind: true } },
          components: { orderBy: { sortOrder: "asc" }, select: { name: true, quantity: true } },
        },
      },
    },
  });

  const tickets = orders.flatMap((o) => {
    const rounds = new Map<number, typeof o.items>();
    for (const i of o.items) rounds.set(i.round, [...(rounds.get(i.round) ?? []), i]);
    return [...rounds].flatMap(([round, items]) => {
      const toCook = (i: (typeof items)[number]) => !i.voidedAt && i.quantity - i.refundedQuantity > 0;
      const live = items.filter(toCook);
      const statuses = live.map((i) => ORDER.indexOf(i.kitchenStatus));
      if (!live.length || Math.min(...statuses) === ORDER.indexOf("SERVED")) return [];
      return [
        {
          id: `${o.id}:${round}`,
          orderId: o.id,
          round,
          orderNumber: o.orderNumber,
          orderType: o.orderType,
          tableNumber: o.tableNumber,
          note: round === 1 ? o.note : null,
          kitchenStatus: ORDER[Math.min(...statuses)],
          createdAt: items[0].createdAt.toISOString(),
          items: items.map((i) => ({
            id: i.id,
            name: i.name,
            // What is left to cook; a line refunded in full keeps its quantity, struck through.
            quantity: toCook(i) ? i.quantity - i.refundedQuantity : i.quantity,
            refunded: i.refundedQuantity,
            note: i.note,
            voided: !!i.voidedAt,
            fullyRefunded: !i.voidedAt && !toCook(i),
            modifiers: i.modifiers,
            components: i.components,
          })),
        },
      ];
    });
  });
  return tickets.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export type KitchenTicket = Awaited<ReturnType<typeof getKitchenTickets>>[number];
