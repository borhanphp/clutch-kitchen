import { prisma } from "@/lib/prisma";

export async function getKitchenTickets(since: Date) {
  const orders = await prisma.order.findMany({
    where: { status: "COMPLETED", kitchenStatus: { not: "SERVED" }, createdAt: { gte: since } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      orderNumber: true,
      orderType: true,
      tableNumber: true,
      note: true,
      kitchenStatus: true,
      createdAt: true,
      items: { select: { id: true, name: true, quantity: true, note: true } },
    },
  });
  return orders.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() }));
}

export type KitchenTicket = Awaited<ReturnType<typeof getKitchenTickets>>[number];
