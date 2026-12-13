import { NextResponse, type NextRequest } from "next/server";
import { errorResponse, parseBody, ApiError } from "@/lib/api";
import { createOnlineOrder, onlineOrderSchema } from "@/lib/orders";
import { storefrontState } from "@/lib/storefront";
import { phoneKey } from "@/lib/customers";
import { isLimited, recordFailure } from "@/lib/rate-limit";
import { isMultiBranch } from "@/lib/branch";
import { orderRef } from "@/lib/order-ref";
import { prisma } from "@/lib/prisma";

const WINDOW_MS = 15 * 60 * 1000;

/** A guest places an order on the restaurant's storefront. Public: no session. */
export async function POST(req: NextRequest) {
  try {
    const state = await storefrontState();
    if (!state.open) throw new ApiError(state.reason === "no-tenant" ? 404 : 409, "Online ordering is not available right now");
    const body = await parseBody(req, onlineOrderSchema);
    if (body.orderType === "DELIVERY" && !state.settings.storefront.delivery) throw new ApiError(400, "This restaurant does not deliver");
    if (body.orderType === "TAKEAWAY" && !state.settings.storefront.pickup) throw new ApiError(400, "This restaurant does not take pickup orders");

    // Stop a script from flooding the kitchen: per phone number and per address, per restaurant.
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const keys = [`order:${state.tenant.id}:phone:${phoneKey(body.phone)}`, `order:${state.tenant.id}:ip:${ip}`];
    if (isLimited(keys[0], 5) || isLimited(keys[1], 15)) {
      throw new ApiError(429, "Too many orders in a short time. Please call the restaurant.");
    }
    const order = await createOnlineOrder(body, state.settings);
    for (const k of keys) recordFailure(k, WINDOW_MS);
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id: order.branchId }, select: { code: true } });
    return NextResponse.json(
      {
        token: order.publicToken,
        ref: orderRef(order.orderNumber, (await isMultiBranch()) ? branch.code : null),
        total: Number(order.total),
      },
      { status: 201 },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
