import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { PosClient } from "./pos-client";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Point of sale");

export default async function PosPage() {
  await requireCapability("pos");
  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      items: {
        where: { active: true, archived: false },
        orderBy: { name: "asc" },
        select: { id: true, name: true, price: true, description: true },
      },
    },
  });

  return (
    <PosClient
      categories={categories
        .filter((c) => c.items.length > 0)
        .map((c) => ({
          id: c.id,
          name: c.name,
          items: c.items.map((i) => ({ ...i, price: Number(i.price) })),
        }))}
    />
  );
}
