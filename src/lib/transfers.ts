import { z } from "zod";
import { prisma, type Tx } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { canUseBranch, currentBranchId } from "@/lib/branch";
import { changeStock, deductStock, lockInventoryItem, round4, weightedAverageCost } from "@/lib/inventory";
import { currentOrgId } from "@/lib/tenant";
import type { AppSettings } from "@/lib/settings";

// Stock sent from one branch to another (a central kitchen supplying outlets, or lending to a busy
// branch). Sending takes it out of the sender at once (TRANSFER_OUT). The receiver counts what
// arrived: that goes into its stock at the sender's cost (TRANSFER_IN), and any shortfall is
// recorded as waste at the receiver. An unreceived transfer can be cancelled, returning the stock.

const TX = { timeout: 20_000, maxWait: 10_000 };

export const sendTransferSchema = z.object({
  toBranchId: z.string().min(1),
  note: z.string().trim().max(300).optional(),
  lines: z
    .array(z.object({ inventoryItemId: z.string().min(1), quantity: z.number().positive().max(1_000_000) }))
    .min(1, "Add at least one item")
    .max(200),
});

export const receiveTransferSchema = z.object({
  lines: z.array(z.object({ lineId: z.string().min(1), receivedQuantity: z.number().min(0).max(1_000_000) })).min(1),
  note: z.string().trim().max(300).optional(),
});

export async function sendTransfer(input: z.infer<typeof sendTransferSchema>, userId: string, settings: AppSettings) {
  const fromBranchId = await currentBranchId();
  if (input.toBranchId === fromBranchId) throw new ApiError(400, "Pick another branch to send to");
  const ids = input.lines.map((l) => l.inventoryItemId);
  if (new Set(ids).size !== ids.length) throw new ApiError(400, "Each item can only be listed once");
  const orgId = await currentOrgId();

  return prisma.$transaction(async (tx) => {
    const to = await tx.branch.findUnique({ where: { id: input.toBranchId }, select: { id: true, name: true, active: true } });
    if (!to?.active) throw new ApiError(409, "That branch is closed or no longer exists");

    // Locked in a fixed order so two transfers touching the same items cannot deadlock.
    const lines = [...input.lines].sort((a, b) => a.inventoryItemId.localeCompare(b.inventoryItemId));
    const costed: { inventoryItemId: string; quantity: number; unitCost: number; name: string }[] = [];
    for (const l of lines) {
      const item = await lockInventoryItem(tx, l.inventoryItemId, fromBranchId);
      if (item.archived) throw new ApiError(409, `${item.name} is archived`);
      await deductStock(tx, fromBranchId, l.inventoryItemId, l.quantity, settings.allowNegativeStock);
      costed.push({ inventoryItemId: l.inventoryItemId, quantity: round4(l.quantity), unitCost: Number(item.unitCost), name: item.name });
    }

    const counter = await tx.counter.upsert({
      where: { id: `${orgId}:transferNumber` },
      update: { value: { increment: 1 } },
      create: { id: `${orgId}:transferNumber`, value: 1 },
    });
    const transfer = await tx.stockTransfer.create({
      data: {
        number: counter.value,
        fromBranchId,
        toBranchId: to.id,
        note: input.note || null,
        sentById: userId,
        lines: { create: costed.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.quantity, unitCost: l.unitCost })) },
      },
      include: { lines: true },
    });
    await tx.stockMovement.createMany({
      data: costed.map((l) => ({
        branchId: fromBranchId,
        inventoryItemId: l.inventoryItemId,
        type: "TRANSFER_OUT" as const,
        quantity: -l.quantity,
        unitCost: l.unitCost,
        transferId: transfer.id,
        userId,
        note: `Transfer #${transfer.number} to ${to.name}`,
      })),
    });
    await audit(
      {
        userId,
        action: "transfer.send",
        entity: "StockTransfer",
        entityId: transfer.id,
        branchId: fromBranchId,
        summary: `Sent transfer #${transfer.number} to ${to.name}: ${costed.map((l) => `${l.name} ${l.quantity}`).join(", ")}`,
      },
      tx,
    );
    return transfer;
  }, TX);
}

async function lockTransfer(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "StockTransfer" WHERE "id" = ${id} AND "organizationId" = ${await currentOrgId()} FOR UPDATE`;
  const transfer = await tx.stockTransfer.findUnique({
    where: { id },
    include: { lines: { include: { inventoryItem: { select: { name: true } } } }, fromBranch: { select: { name: true } }, toBranch: { select: { name: true } } },
  });
  if (!transfer) throw new ApiError(404, "Transfer not found");
  if (transfer.status !== "SENT") throw new ApiError(409, `This transfer was already ${transfer.status.toLowerCase()}`);
  return transfer;
}

export async function receiveTransfer(id: string, input: z.infer<typeof receiveTransferSchema>, userId: string) {
  return prisma.$transaction(async (tx) => {
    const transfer = await lockTransfer(tx, id);
    if (!(await canUseBranch(transfer.toBranchId))) throw new ApiError(403, `Only staff of ${transfer.toBranch.name} can receive this`);
    const given = new Map(input.lines.map((l) => [l.lineId, l.receivedQuantity]));
    if (given.size !== transfer.lines.length || transfer.lines.some((l) => !given.has(l.id))) {
      throw new ApiError(400, "Count every line of the transfer");
    }
    const notes: string[] = [];
    const lines = [...transfer.lines].sort((a, b) => a.inventoryItemId.localeCompare(b.inventoryItemId));
    for (const line of lines) {
      const sent = Number(line.quantity);
      const received = round4(given.get(line.id)!);
      if (received > sent) throw new ApiError(400, `More ${line.inventoryItem.name} received than was sent`);
      const cost = Number(line.unitCost);
      // The full amount comes in at the sender's cost; what did not arrive goes out again as waste,
      // so the loss shows in the receiving branch's waste report.
      const here = await lockInventoryItem(tx, line.inventoryItemId, transfer.toBranchId);
      const newCost = weightedAverageCost(Number(here.quantity), Number(here.unitCost), sent, cost);
      await changeStock(tx, transfer.toBranchId, line.inventoryItemId, sent, newCost);
      const shortfall = round4(sent - received);
      if (shortfall > 0) await changeStock(tx, transfer.toBranchId, line.inventoryItemId, -shortfall);
      await tx.stockTransferLine.update({ where: { id: line.id }, data: { receivedQuantity: received } });
      await tx.stockMovement.createMany({
        data: [
          {
            branchId: transfer.toBranchId,
            inventoryItemId: line.inventoryItemId,
            type: "TRANSFER_IN" as const,
            quantity: sent,
            unitCost: cost,
            transferId: transfer.id,
            userId,
            note: `Transfer #${transfer.number} from ${transfer.fromBranch.name}`,
          },
          ...(shortfall > 0
            ? [
                {
                  branchId: transfer.toBranchId,
                  inventoryItemId: line.inventoryItemId,
                  type: "WASTE" as const,
                  quantity: -shortfall,
                  unitCost: cost,
                  transferId: transfer.id,
                  userId,
                  note: `Short on transfer #${transfer.number}`,
                },
              ]
            : []),
        ],
      });
      if (shortfall > 0) notes.push(`${line.inventoryItem.name} short by ${shortfall}`);
    }
    const done = await tx.stockTransfer.update({
      where: { id },
      data: {
        status: "RECEIVED",
        receivedById: userId,
        receivedAt: new Date(),
        note: input.note ? [transfer.note, `Received: ${input.note}`].filter(Boolean).join(" · ") : transfer.note,
      },
    });
    await audit(
      {
        userId,
        action: "transfer.receive",
        entity: "StockTransfer",
        entityId: id,
        branchId: transfer.toBranchId,
        summary: `Received transfer #${transfer.number} from ${transfer.fromBranch.name}${notes.length ? `: ${notes.join(", ")}` : " in full"}`,
      },
      tx,
    );
    return done;
  }, TX);
}

export async function cancelTransfer(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const transfer = await lockTransfer(tx, id);
    if (!(await canUseBranch(transfer.fromBranchId))) throw new ApiError(403, `Only staff of ${transfer.fromBranch.name} can cancel this`);
    const lines = [...transfer.lines].sort((a, b) => a.inventoryItemId.localeCompare(b.inventoryItemId));
    for (const line of lines) {
      // Back at the cost it left with.
      const here = await lockInventoryItem(tx, line.inventoryItemId, transfer.fromBranchId);
      const qty = Number(line.quantity);
      const newCost = weightedAverageCost(Number(here.quantity), Number(here.unitCost), qty, Number(line.unitCost));
      await changeStock(tx, transfer.fromBranchId, line.inventoryItemId, qty, newCost);
    }
    await tx.stockMovement.createMany({
      data: lines.map((l) => ({
        branchId: transfer.fromBranchId,
        inventoryItemId: l.inventoryItemId,
        type: "TRANSFER_IN" as const,
        quantity: Number(l.quantity),
        unitCost: l.unitCost,
        transferId: transfer.id,
        userId,
        note: `Transfer #${transfer.number} cancelled`,
      })),
    });
    const cancelled = await tx.stockTransfer.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    await audit(
      {
        userId,
        action: "transfer.cancel",
        entity: "StockTransfer",
        entityId: id,
        branchId: transfer.fromBranchId,
        summary: `Cancelled transfer #${transfer.number} to ${transfer.toBranch.name}; stock returned`,
      },
      tx,
    );
    return cancelled;
  }, TX);
}

export type TransferView = Awaited<ReturnType<typeof listTransfers>>[number];

/** Transfers into or out of a branch, open ones first, then the most recent. */
export async function listTransfers(branchId: string, take = 100) {
  const rows = await prisma.stockTransfer.findMany({
    where: { OR: [{ fromBranchId: branchId }, { toBranchId: branchId }] },
    orderBy: [{ sentAt: "desc" }],
    take,
    include: {
      fromBranch: { select: { id: true, name: true, code: true } },
      toBranch: { select: { id: true, name: true, code: true } },
      sentBy: { select: { name: true } },
      receivedBy: { select: { name: true } },
      lines: { include: { inventoryItem: { select: { name: true, unit: true } } } },
    },
  });
  return rows
    .map((t) => ({
      id: t.id,
      number: t.number,
      status: t.status,
      direction: t.toBranchId === branchId ? ("in" as const) : ("out" as const),
      from: t.fromBranch,
      to: t.toBranch,
      note: t.note,
      sentBy: t.sentBy.name,
      receivedBy: t.receivedBy?.name ?? null,
      sentAt: t.sentAt.toISOString(),
      receivedAt: t.receivedAt?.toISOString() ?? null,
      cancelledAt: t.cancelledAt?.toISOString() ?? null,
      value: round4(t.lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost), 0)),
      lines: t.lines
        .map((l) => ({
          id: l.id,
          inventoryItemId: l.inventoryItemId,
          name: l.inventoryItem.name,
          unit: l.inventoryItem.unit,
          quantity: Number(l.quantity),
          unitCost: Number(l.unitCost),
          receivedQuantity: l.receivedQuantity == null ? null : Number(l.receivedQuantity),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => Number(b.status === "SENT") - Number(a.status === "SENT"));
}
