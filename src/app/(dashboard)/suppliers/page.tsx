import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { SuppliersClient } from "./suppliers-client";
import { titled } from "@/lib/i18n-server";
import { supplierDues } from "@/lib/supplier-dues";

export const generateMetadata = titled("Suppliers");

export default async function SuppliersPage() {
  await requireCapability("suppliers");
  const [suppliers, dues] = await Promise.all([
    prisma.supplier.findMany({
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: {
        _count: { select: { inventoryItems: true, purchases: true, payments: true, purchaseOrders: true } },
        purchases: { orderBy: { receivedAt: "desc" }, take: 1, select: { receivedAt: true } },
      },
    }),
    supplierDues(),
  ]);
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
        openingBalance: Number(s.openingBalance),
        paymentTermsDays: s.paymentTermsDays,
        owed: dues.get(s.id)?.owed ?? 0,
        overdue: dues.get(s.id)?.overdue ?? 0,
        credit: dues.get(s.id)?.credit ?? 0,
        // Kept rather than deleted when anything refers to it.
        hasHistory: s._count.purchases + s._count.payments + s._count.purchaseOrders > 0 || Number(s.openingBalance) > 0,
      }))}
    />
  );
}
