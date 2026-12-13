import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { assertImage, assertLink, bannerSchema } from "@/lib/site-content";

export const POST = route("menu:edit", async ({ req, session }) => {
  const body = await parseBody(req, bannerSchema);
  await assertImage(prisma, body.imageId);
  await assertLink(prisma, body.link);
  const last = await prisma.siteBanner.aggregate({ _max: { sortOrder: true } });
  const banner = await prisma.siteBanner.create({ data: { ...body, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  await audit({
    userId: session.user.id,
    action: "site.banner.create",
    entity: "SiteBanner",
    entityId: banner.id,
    summary: `Added a website banner${banner.title ? `: ${banner.title}` : ""}`,
  });
  return NextResponse.json(banner, { status: 201 });
});
