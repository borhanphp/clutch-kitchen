import { NextResponse } from "next/server";
import { ApiError, errorResponse } from "@/lib/api";
import { asRestaurant, preflight, withCors } from "@/lib/public-api";
import { guestOrderStatus } from "@/lib/guest-orders";

export const dynamic = "force-dynamic";

/** A guest's order, by the unguessable token they got when placing it. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; token: string }> }) {
  try {
    const { slug, token } = await params;
    const data = await asRestaurant(slug, false, async ({ tenant, settings }) => {
      const order = await guestOrderStatus(token);
      if (!order) throw new ApiError(404, "Order not found");
      return {
        restaurant: { slug: tenant.slug, name: settings.restaurantName || tenant.name, phone: settings.phone, language: settings.language },
        locale: { currency: settings.currency, locale: settings.locale, timezone: settings.timezone },
        order,
      };
    });
    return withCors(NextResponse.json(data, { headers: { "Cache-Control": "no-store" } }));
  } catch (e) {
    return withCors(errorResponse(e));
  }
}

export const OPTIONS = preflight;
