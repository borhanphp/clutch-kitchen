import { prisma } from "@/lib/prisma";
import { route } from "@/lib/api";

export const GET = route<{ id: string }>("inventory:view", async ({ params }) => {
  const movements = await prisma.stockMovement.findMany({
    where: { inventoryItemId: params.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      user: { select: { name: true } },
      purchase: { select: { reference: true, supplier: { select: { name: true } } } },
    },
  });
  return movements.map((m) => ({
    id: m.id,
    type: m.type,
    quantity: Number(m.quantity),
    unitCost: Number(m.unitCost),
    note: m.note,
    user: m.user?.name ?? null,
    supplier: m.purchase?.supplier?.name ?? null,
    reference: m.purchase?.reference ?? null,
    createdAt: m.createdAt.toISOString(),
  }));
});
