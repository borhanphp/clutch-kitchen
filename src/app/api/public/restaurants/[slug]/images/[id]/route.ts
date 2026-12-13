import { type NextRequest } from "next/server";
import { errorResponse } from "@/lib/api";
import { asRestaurant, preflight, withCors } from "@/lib/public-api";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** A website picture (banner or dish photo). A picture never changes (a new one gets a new id), so caches keep it. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  try {
    const { slug, id } = await params;
    const image = await asRestaurant(slug, false, () =>
      prisma.siteImage.findUnique({ where: { id }, select: { mime: true, data: true } }),
    );
    if (!image) return withCors(new Response("Not found", { status: 404 }));
    return withCors(
      new Response(Buffer.from(image.data), {
        headers: {
          "Content-Type": image.mime,
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
        },
      }),
    );
  } catch (e) {
    return withCors(errorResponse(e));
  }
}

export const OPTIONS = preflight;
