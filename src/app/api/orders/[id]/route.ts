import { prisma } from "@/lib/prisma";
import { route } from "@/lib/api";

export const GET = route<{ id: string }>("orders:view", async ({ params }) => {
  return prisma.order.findUniqueOrThrow({
    where: { id: params.id },
    include: {
      items: true,
      payments: true,
      createdBy: { select: { name: true } },
      voidedBy: { select: { name: true } },
    },
  });
});
