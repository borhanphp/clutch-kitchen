import { NextResponse, type NextRequest } from "next/server";
import { errorResponse, ApiError } from "@/lib/api";
import { storefrontState } from "@/lib/storefront";
import { placeGuestOrder } from "@/lib/guest-orders";

/** A guest places an order on the restaurant's storefront. Public: no session. */
export async function POST(req: NextRequest) {
  try {
    const state = await storefrontState();
    if (!state.open) throw new ApiError(state.reason === "no-tenant" ? 404 : 409, "Online ordering is not available right now");
    return NextResponse.json(await placeGuestOrder(req, state.settings, state.tenant.id), { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
