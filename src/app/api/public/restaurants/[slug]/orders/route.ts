import { NextResponse, type NextRequest } from "next/server";
import { ApiError, errorResponse } from "@/lib/api";
import { asRestaurant, preflight, withCors } from "@/lib/public-api";
import { placeGuestOrder } from "@/lib/guest-orders";

/** A guest places an order on the restaurant website. Public: no session. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const order = await asRestaurant(slug, true, async ({ tenant, settings }) => {
      if (!settings.storefront.pickup && !settings.storefront.delivery) {
        throw new ApiError(409, "Online ordering is not available right now");
      }
      return placeGuestOrder(req, settings, tenant.id);
    });
    return withCors(NextResponse.json(order, { status: 201 }));
  } catch (e) {
    return withCors(errorResponse(e));
  }
}

export const OPTIONS = preflight;
