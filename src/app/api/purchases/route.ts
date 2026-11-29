import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { lockInventoryItem, round4, weightedAverageCost } from "@/lib/inventory";
import { round2 } from "@/lib/pricing";

export const GET = route("inventory:view", async () =>
  prisma.purchase.findMany({
    take: 50,
    orderBy: { receivedAt: "desc" },
    include: {
      supplier: { select: { name: true } },
      createdBy: { select: { name: true } },
      _count: { select: { movements: true } },
    },
  }),
);

const schema = z.object({
  supplierId: z.string().min(1).nullable().optional(),
  reference: z.string().trim().max(60).optional(),
  note: z.string().trim().max(300).optional(),
  updateCost: z.boolean().default(true),
  lines: z
    .array(
      z.object({
        inventoryItemId: z.string().min(1),
        quantity: z.number().positive("Quantities must be above zero"),
        unitCost: z.number().nonnegative(),
      }),
    )
    .min(1, "Add at least one line")
    .max(100),
});

export const POST = route("inventory:edit", async ({ req, session }) => {
  const body = await parseBody(req, schema);
  const ids = body.lines.map((l) => l.inventoryItemId);
  if (new Set(ids).size !== ids.length) {
    throw new ApiError(400, "Each stock item can only appear once per delivery");
  }
  const total = round2(body.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));

  const purchase = await prisma.$transaction(
    async (tx) => {
      const created = await tx.purchase.create({
        data: {
          supplierId: body.supplierId ?? null,
          reference: body.reference || null,
          note: body.note || null,
          total,
          createdById: session.user.id,
        },
      });

      for (const line of body.lines) {
        const item = await lockInventoryItem(tx, line.inventoryItemId);
        if (item.archived) throw new ApiError(409, `${item.name} is archived`);
        const qty = Number(item.quantity);
        await tx.inventoryItem.update({
          where: { id: item.id },
          data: {
            quantity: round4(qty + line.quantity),
            unitCost: body.updateCost
              ? weightedAverageCost(qty, Number(item.unitCost), line.quantity, line.unitCost)
              : undefined,
            supplierId: body.supplierId ?? undefined,
          },
        });
        await tx.stockMovement.create({
          data: {
            inventoryItemId: item.id,
            type: "PURCHASE",
            quantity: line.quantity,
            unitCost: line.unitCost,
            purchaseId: created.id,
            userId: session.user.id,
            note: body.reference ? `Delivery ${body.reference}` : "Delivery",
          },
        });
      }

      await audit(
        {
          userId: session.user.id,
          action: "purchase.receive",
          entity: "Purchase",
          entityId: created.id,
          summary: `Received ${body.lines.length} line(s) worth ${total.toFixed(2)}${body.reference ? ` (ref ${body.reference})` : ""}`,
        },
        tx,
      );
      return created;
    },
    { timeout: 30_000, maxWait: 10_000 },
  );

  return NextResponse.json(purchase, { status: 201 });
});
