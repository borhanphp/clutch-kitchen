import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { currentBranch } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";
import { listTransfers } from "@/lib/transfers";
import { titled } from "@/lib/i18n-server";
import { TransfersClient } from "./transfers-client";

export const generateMetadata = titled("Stock transfers");

export default async function TransfersPage() {
  const session = await requireCapability("inventory:view");
  const branch = await currentBranch();
  const [transfers, items, branches] = await Promise.all([
    listTransfers(branch.id),
    prisma.inventoryItem.findMany({ where: { archived: false }, orderBy: { name: "asc" }, include: withStock(branch.id) }),
    // Any open branch can be sent to, not only those the sender works at.
    prisma.branch.findMany({
      where: { active: true, id: { not: branch.id } },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true, code: true },
    }),
  ]);

  return (
    <TransfersClient
      branch={branch}
      transfers={transfers}
      destinations={branches}
      canEdit={can(session.user.role, "inventory:edit")}
      items={items.map(flattenStock).map((i) => ({
        id: i.id,
        name: i.name,
        unit: i.unit,
        quantity: Number(i.quantity),
        unitCost: Number(i.unitCost),
      }))}
    />
  );
}
