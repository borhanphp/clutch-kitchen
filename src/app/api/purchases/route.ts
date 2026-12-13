import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { changeStock, lockInventoryItem, weightedAverageCost } from "@/lib/inventory";
import { round2 } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { fulfilOrder } from "@/lib/purchase-orders";
import { deliveryPaymentSchema, dueDateFor, payOutFromTill } from "@/lib/supplier-dues";
import { expiryDateSchema, expiryFor, recordBatch } from "@/lib/expiry";
import { countOf } from "@/lib/format";

export const GET = route("inventory:view", async () =>
  prisma.purchase.findMany({
    where: { branchId: await currentBranchId() },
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
  // The purchase order this delivery fills; it is marked received.
  purchaseOrderId: z.string().min(1).optional(),
  // Left out: paid in full on delivery (how every delivery worked before dues were tracked).
  payment: deliveryPaymentSchema.optional(),
  lines: z
    .array(
      z.object({
        inventoryItemId: z.string().min(1),
        quantity: z.number().positive("Quantities must be above zero"),
        unitCost: z.number().nonnegative(),
        // Left out: today plus the item's shelf life (if it has one).
        expiresOn: expiryDateSchema,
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
  const paid = round2(body.payment?.paid ?? total);
  if (paid > total) throw new ApiError(400, "Paid now cannot be more than the delivery total");
  const amountDue = round2(total - paid);
  const { timezone } = await getSettings();
  if (amountDue > 0 && !body.supplierId) throw new ApiError(400, "Pick the supplier to buy on credit");
  // Deliveries arrive at the branch the user is working in.
  const branchId = await currentBranchId();

  const purchase = await prisma.$transaction(
    async (tx) => {
      const supplier = body.supplierId
        ? await tx.supplier.findUnique({ where: { id: body.supplierId }, select: { name: true, paymentTermsDays: true } })
        : null;
      if (body.supplierId && !supplier) throw new ApiError(409, "That supplier no longer exists. Refresh the page.");
      if (body.payment?.fromTill && paid > 0) {
        await payOutFromTill(tx, session.user.id, branchId, paid, `Delivery${supplier ? ` from ${supplier.name}` : ""}${body.reference ? ` (${body.reference})` : ""}`);
      }
      const now = new Date();
      const created = await tx.purchase.create({
        data: {
          branchId,
          receivedAt: now,
          amountDue,
          dueAt: amountDue > 0 ? dueDateFor(now, supplier?.paymentTermsDays ?? null, timezone) : null,
          supplierId: body.supplierId ?? null,
          reference: body.reference || null,
          note: body.note || null,
          total,
          createdById: session.user.id,
        },
      });

      const po = body.purchaseOrderId ? await fulfilOrder(tx, body.purchaseOrderId, created.id, branchId) : null;

      for (const line of body.lines) {
        const item = await lockInventoryItem(tx, line.inventoryItemId, branchId);
        if (item.archived) throw new ApiError(409, `${item.name} is archived`);
        const qty = Number(item.quantity);
        await changeStock(
          tx,
          branchId,
          item.id,
          line.quantity,
          body.updateCost ? weightedAverageCost(qty, Number(item.unitCost), line.quantity, line.unitCost) : undefined,
        );
        if (body.supplierId) {
          await tx.inventoryItem.update({ where: { id: item.id }, data: { supplierId: body.supplierId } });
        }
        await tx.stockMovement.create({
          data: {
            branchId,
            inventoryItemId: item.id,
            type: "PURCHASE",
            quantity: line.quantity,
            unitCost: line.unitCost,
            purchaseId: created.id,
            userId: session.user.id,
            note: body.reference ? `Delivery ${body.reference}` : "Delivery",
          },
        });
        await recordBatch(tx, {
          branchId,
          inventoryItemId: item.id,
          quantity: line.quantity,
          expiresOn: expiryFor(line.expiresOn, item.shelfLifeDays, timezone),
          purchaseId: created.id,
        });
      }

      await audit(
        {
          userId: session.user.id,
          action: "purchase.receive",
          entity: "Purchase",
          entityId: created.id,
          summary: `Received ${countOf(body.lines.length, "line", "lines")} worth ${total.toFixed(2)}${body.reference ? ` (ref ${body.reference})` : ""}${po ? ` for purchase order #${po.number}` : ""}${amountDue > 0 ? `, ${amountDue.toFixed(2)} on credit` : ""}${body.payment?.fromTill && paid > 0 ? `, ${paid.toFixed(2)} paid from the till` : ""}`,
        },
        tx,
      );
      return created;
    },
    { timeout: 30_000, maxWait: 10_000 },
  );

  return NextResponse.json(purchase, { status: 201 });
});
