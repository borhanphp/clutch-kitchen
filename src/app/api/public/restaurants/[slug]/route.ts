import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/api";
import { asRestaurant, preflight, withCors } from "@/lib/public-api";
import { storefrontMenu } from "@/lib/storefront";
import { prisma } from "@/lib/prisma";
import { siteHome } from "@/lib/site-content";

export const dynamic = "force-dynamic";

/**
 * A restaurant's website: who it is, its home page, its branches and one branch's menu at today's prices (?branch=<id>,
 * else the first). Online ordering can be off while the menu is still shown: when the restaurant takes
 * neither pickup nor delivery orders, or the branch does not take online orders.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const data = await asRestaurant(slug, true, async ({ tenant, settings }) => {
      const branches = await prisma.branch.findMany({
        where: { active: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true, name: true, address: true, phone: true, acceptsOnline: true },
      });
      const wanted = req.nextUrl.searchParams.get("branch");
      const branch =
        branches.find((b) => b.id === wanted) ?? branches.find((b) => b.acceptsOnline) ?? branches[0] ?? null;
      const s = settings.storefront;
      const menu = branch ? await storefrontMenu(branch.id, settings) : [];
      return {
        restaurant: {
          slug: tenant.slug,
          name: settings.restaurantName || tenant.name,
          phone: settings.phone,
          address: settings.address,
          notice: s.notice,
          language: settings.language,
        },
        locale: { currency: settings.currency, locale: settings.locale, timezone: settings.timezone },
        taxRate: settings.taxRate,
        ordering: {
          open: Boolean(branch?.acceptsOnline) && (s.pickup || s.delivery),
          pickup: s.pickup,
          delivery: s.delivery,
          deliveryFee: s.deliveryFee,
          minOrder: s.minOrder,
        },
        branches: branches.map((b) => ({ id: b.id, name: b.name, address: b.address, phone: b.phone, online: b.acceptsOnline })),
        branchId: branch?.id ?? null,
        menu,
        // The home page above the full menu: banner slides and rows of dishes (ids from menu).
        home: await siteHome(branch?.id ?? null, menu),
      };
    });
    return withCors(NextResponse.json(data));
  } catch (e) {
    return withCors(errorResponse(e));
  }
}

export const OPTIONS = preflight;
