import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { createOrder, createOrderSchema } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { audit } from "@/lib/audit";

export const GET = route("orders:view", async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const take = Math.min(Number(sp.get("take")) || 25, 100);
  const page = Math.max(Number(sp.get("page")) || 1, 1);
  const where = sp.get("status") === "VOIDED" ? { status: "VOIDED" as const } : {};
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      take,
      skip: (page - 1) * take,
      orderBy: { createdAt: "desc" },
      include: { items: true, payments: true, createdBy: { select: { name: true } } },
    }),
    prisma.order.count({ where }),
  ]);
  return { orders, total, page, take };
});

export const POST = route("pos", async ({ req, session }) => {
  const body = await parseBody(req, createOrderSchema);
  const settings = await getSettings();
  const order = await createOrder(body, session.user.id, settings);
  if (order.discount.gt(0)) {
    await audit({
      userId: session.user.id,
      action: "order.discount",
      entity: "Order",
      entityId: order.id,
      summary: `Discount of ${order.discount.toFixed(2)} on order #${order.orderNumber}`,
    });
  }
  return NextResponse.json(order, { status: 201 });
});
