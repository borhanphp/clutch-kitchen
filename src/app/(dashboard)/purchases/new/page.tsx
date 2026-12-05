import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ReceiveForm } from "./receive-form";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Receive delivery");

export const dynamic = "force-dynamic";

export default async function NewPurchasePage({ searchParams }: { searchParams: Promise<{ po?: string }> }) {
  const session = await requireCapability("inventory:edit");
  const { po: poId } = await searchParams;
  const [inventory, suppliers, po, shift] = await Promise.all([
    prisma.inventoryItem.findMany({
      // Prep items are made in-house (Inventory → Make batch), never delivered.
      where: { archived: false, isPrep: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: true, unitCost: true, quantity: true, supplierId: true, shelfLifeDays: true },
    }),
    prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    // Receiving against a purchase order starts from what was ordered.
    poId
      ? prisma.purchaseOrder.findFirst({
          where: { id: poId, status: { in: ["DRAFT", "SENT"] } },
          select: { id: true, number: true, supplierId: true, lines: { select: { inventoryItemId: true, quantity: true, unitCost: true } } },
        })
      : null,
    prisma.shift.findFirst({ where: { openedById: session.user.id, closedAt: null }, select: { id: true } }),
  ]);
  return (
    <ReceiveForm
      suppliers={suppliers}
      hasShift={!!shift}
      order={
        po
          ? {
              id: po.id,
              number: po.number,
              supplierId: po.supplierId,
              lines: po.lines.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: Number(l.quantity), unitCost: Number(l.unitCost) })),
            }
          : null
      }
      inventory={inventory.map((i) => ({ ...i, unitCost: Number(i.unitCost), quantity: Number(i.quantity) }))}
    />
  );
}
