import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { SuppliersClient } from "./suppliers-client";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Suppliers");

export default async function SuppliersPage() {
  await requireCapability("suppliers");
  const suppliers = await prisma.supplier.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: {
      _count: { select: { inventoryItems: true, purchases: true } },
      purchases: { orderBy: { receivedAt: "desc" }, take: 1, select: { receivedAt: true } },
    },
  });
  return (
    <SuppliersClient
      suppliers={suppliers.map((s) => ({
        id: s.id,
        name: s.name,
        contactName: s.contactName,
        phone: s.phone,
        email: s.email,
        notes: s.notes,
        active: s.active,
        items: s._count.inventoryItems,
        deliveries: s._count.purchases,
        lastDelivery: s.purchases[0]?.receivedAt.toISOString() ?? null,
      }))}
    />
  );
}
