import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, route } from "@/lib/api";
import { removeUnusedImages } from "@/lib/site-content";
import { MAX_IMAGE_BYTES, sniffImage } from "@/lib/image-sniff";

// Uploads one picture for the website (the browser has already shrunk it). The body is the file itself;
// its size in pixels comes in the query (?w=&h=), used only to lay the page out before it loads.
export const POST = route("menu:edit", async ({ req }) => {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_IMAGE_BYTES) throw new ApiError(413, "This picture is too large. Use one under 1.5 MB.");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) throw new ApiError(400, "Choose a picture");
  if (bytes.length > MAX_IMAGE_BYTES) throw new ApiError(413, "This picture is too large. Use one under 1.5 MB.");
  const mime = sniffImage(bytes);
  if (!mime) throw new ApiError(400, "Use a JPG, PNG or WebP picture.");
  const size = (v: string | null) => Math.min(10_000, Math.max(1, Math.round(Number(v) || 0)));
  const sp = req.nextUrl.searchParams;
  const image = await prisma.siteImage.create({
    data: { mime, width: size(sp.get("w")), height: size(sp.get("h")), data: bytes },
    select: { id: true, width: true, height: true },
  });
  // Housekeeping while we are here: drop pictures that were uploaded or replaced and are no longer used.
  await removeUnusedImages(prisma);
  return NextResponse.json(image, { status: 201 });
});
