import type { NextRequest } from "next/server";
import { ApiError, parseBody } from "@/lib/api";
import { createOnlineOrder, onlineOrderSchema } from "@/lib/orders";
import { phoneKey } from "@/lib/customers";
import { isLimited, recordFailure } from "@/lib/rate-limit";
import { isMultiBranch } from "@/lib/branch";
import { orderRef } from "@/lib/order-ref";
import { prisma } from "@/lib/prisma";
import type { AppSettings } from "@/lib/settings";

// Orders guests place online: on a restaurant's own domain (/api/storefront/orders) and on the
// restaurant website (../restaurant-website, through /api/public/restaurants/{slug}/orders).

const WINDOW_MS = 15 * 60 * 1000;

/** Validates, rate-limits and places a guest's order. Runs as the restaurant's organization. */
export async function placeGuestOrder(req: NextRequest, settings: AppSettings, orgId: string) {
  const body = await parseBody(req, onlineOrderSchema);
  if (body.orderType === "DELIVERY" && !settings.storefront.delivery) throw new ApiError(400, "This restaurant does not deliver");
  if (body.orderType === "TAKEAWAY" && !settings.storefront.pickup) throw new ApiError(400, "This restaurant does not take pickup orders");

  // Stop a script from flooding the kitchen: per phone number and per address, per restaurant.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const keys = [`order:${orgId}:phone:${phoneKey(body.phone)}`, `order:${orgId}:ip:${ip}`];
  if (isLimited(keys[0], 5) || isLimited(keys[1], 15)) {
    throw new ApiError(429, "Too many orders in a short time. Please call the restaurant.");
  }
  const order = await createOnlineOrder(body, settings);
  for (const k of keys) recordFailure(k, WINDOW_MS);
  const branch = await prisma.branch.findUniqueOrThrow({ where: { id: order.branchId }, select: { code: true } });
  return {
    token: order.publicToken,
    ref: orderRef(order.orderNumber, (await isMultiBranch()) ? branch.code : null),
    total: Number(order.total),
  };
}

export const TRACK_TOKEN = /^[A-Za-z0-9_-]{20,40}$/;

/**
 * Where a guest's order has got to, by its unguessable tracking token. stage: 0 received, 1 accepted,
 * 2 being prepared, 3 ready (or on the way), 4 picked up (or delivered).
 */
export async function guestOrderStatus(token: string) {
  if (!TRACK_TOKEN.test(token)) return null;
  const order = await prisma.order.findUnique({
    where: { publicToken: token },
    select: {
      orderNumber: true,
      status: true,
      kitchenStatus: true,
      orderType: true,
      acceptedAt: true,
      voidReason: true,
      subtotal: true,
      tax: true,
      deliveryFee: true,
      total: true,
      deliveryAddress: true,
      createdAt: true,
      branch: { select: { name: true, code: true, phone: true } },
      items: { where: { voidedAt: null }, select: { name: true, quantity: true, lineTotal: true } },
    },
  });
  if (!order) return null;
  const stage =
    order.status === "COMPLETED"
      ? 4
      : order.kitchenStatus === "READY" || order.kitchenStatus === "SERVED"
        ? 3
        : order.kitchenStatus === "PREPARING"
          ? 2
          : order.acceptedAt
            ? 1
            : 0;
  return {
    ref: orderRef(order.orderNumber, (await isMultiBranch()) ? order.branch.code : null),
    status: order.status,
    stage,
    orderType: order.orderType,
    voidReason: order.voidReason,
    createdAt: order.createdAt.toISOString(),
    branch: { name: order.branch.name, phone: order.branch.phone },
    items: order.items.map((i) => ({ name: i.name, quantity: i.quantity, lineTotal: Number(i.lineTotal) })),
    subtotal: Number(order.subtotal),
    tax: Number(order.tax),
    deliveryFee: Number(order.deliveryFee),
    total: Number(order.total),
    deliveryAddress: order.deliveryAddress,
  };
}
