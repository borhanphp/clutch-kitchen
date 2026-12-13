import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { prepSchema, validatePrep } from "@/lib/prep";
import { currentBranchId } from "@/lib/branch";
import { flattenStock, withStock } from "@/lib/inventory";

export const GET = route("inventory:view", async () => {
  const items = await prisma.inventoryItem.findMany({
    where: { archived: false },
    orderBy: { name: "asc" },
    include: { supplier: { select: { id: true, name: true } }, ...withStock(await currentBranchId()) },
  });
  return items.map(flattenStock);
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(20),
  quantity: z.number().nonnegative("Opening quantity cannot be negative"),
  unitCost: z.number().nonnegative(),
  reorderLevel: z.number().nonnegative(),
  parLevel: z.number().nonnegative().nullable().optional(),
  shelfLifeDays: z.number().int().min(0).max(3650).nullable().optional(),
  trimLossPercent: z.number().min(0).max(95, "Trim loss must be below 95%").default(0),
  supplierId: z.string().min(1).nullable().optional(),
  prep: prepSchema.optional(),
});

export const POST = route("inventory:edit", async ({ req, session }) => {
  const { prep, quantity, unitCost, ...body } = await parseBody(req, createSchema);
  const branchId = await currentBranchId();
  const item = await prisma.$transaction(async (tx) => {
    if (prep) await validatePrep(tx, null, prep);
    // Every branch gets a stock row at the given cost; the opening quantity is in this branch.
    const branches = await tx.branch.findMany({ select: { id: true } });
    const created = await tx.inventoryItem.create({
      data: {
        ...body,
        stock: {
          create: branches.map((b) => ({ branchId: b.id, unitCost, quantity: b.id === branchId ? quantity : 0 })),
        },
        supplierId: body.supplierId ?? null,
        isPrep: !!prep,
        batchYield: prep?.batchYield ?? null,
        prepComponents: prep ? { create: prep.components } : undefined,
      },
    });
    if (quantity > 0) {
      await tx.stockMovement.create({
        data: {
          branchId,
          inventoryItemId: created.id,
          type: "ADJUSTMENT",
          quantity,
          unitCost,
          note: "Opening stock",
          userId: session.user.id,
        },
      });
    }
    await audit(
      {
        userId: session.user.id,
        action: "inventory.create",
        entity: "InventoryItem",
        entityId: created.id,
        summary: `Added ${prep ? "prep item" : "stock item"} ${created.name} (${quantity} ${created.unit})`,
      },
      tx,
    );
    return { ...created, quantity, unitCost };
  });
  return NextResponse.json(item, { status: 201 });
});
