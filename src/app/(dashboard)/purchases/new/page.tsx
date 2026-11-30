import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ReceiveForm } from "./receive-form";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Receive delivery");

export default async function NewPurchasePage() {
  await requireCapability("inventory:edit");
  const [inventory, suppliers] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: { archived: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: true, unitCost: true, quantity: true, supplierId: true },
    }),
    prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return (
    <ReceiveForm
      suppliers={suppliers}
      inventory={inventory.map((i) => ({ ...i, unitCost: Number(i.unitCost), quantity: Number(i.quantity) }))}
    />
  );
}
