import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { ReceiveForm } from "./receive-form";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Receive delivery");

export const dynamic = "force-dynamic";

export default async function NewPurchasePage({ searchParams }: { searchParams: Promise<{ po?: string }> }) {
  const session = await requireCapability("inventory:edit");
  const { po: poId } = await searchParams;
  const branchId = await currentBranchId();
  const [stocked, suppliers, po, shift] = await Promise.all([
    prisma.inventoryItem.findMany({
      // Prep items are made in-house (Inventory → Make batch), never delivered.
      where: { archived: false, isPrep: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: true, supplierId: true, shelfLifeDays: true, ...withStock(branchId) },
    }),
    prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    // Receiving against a purchase order starts from what was ordered.
    poId
      ? prisma.purchaseOrder.findFirst({
          where: { id: poId, branchId, status: { in: ["DRAFT", "SENT"] } },
          select: { id: true, number: true, supplierId: true, lines: { select: { inventoryItemId: true, quantity: true, unitCost: true } } },
        })
      : null,
    prisma.shift.findFirst({ where: { openedById: session.user.id, branchId, closedAt: null }, select: { id: true } }),
  ]);
  const inventory = stocked.map(flattenStock);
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
