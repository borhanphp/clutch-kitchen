import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { describeChanges } from "@/lib/audit-diff";
import { assertImage, assertLink, bannerSchema } from "@/lib/site-content";

const patchSchema = bannerSchema.partial();
const KEYS = ["title", "subtitle", "buttonText", "link", "active"] as const;

export const PATCH = route<{ id: string }>("menu:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, patchSchema);
  const before = await prisma.siteBanner.findUniqueOrThrow({ where: { id: params.id } });
  if (body.imageId) await assertImage(prisma, body.imageId);
  if (body.link) await assertLink(prisma, body.link);
  const banner = await prisma.siteBanner.update({ where: { id: params.id }, data: body });
  const changes = [describeChanges(before, banner, [...KEYS]), body.imageId && body.imageId !== before.imageId ? "new picture" : ""]
    .filter(Boolean)
    .join("; ");
  await audit({
    userId: session.user.id,
    action: "site.banner.update",
    entity: "SiteBanner",
    entityId: banner.id,
    summary: `Edited a website banner${banner.title ? ` (${banner.title})` : ""}: ${changes || "no changes"}`,
  });
  return banner;
});

export const DELETE = route<{ id: string }>("menu:edit", async ({ params, session }) => {
  const banner = await prisma.siteBanner.delete({ where: { id: params.id } });
  await audit({
    userId: session.user.id,
    action: "site.banner.delete",
    entity: "SiteBanner",
    entityId: banner.id,
    summary: `Removed a website banner${banner.title ? `: ${banner.title}` : ""}`,
  });
  return { ok: true };
});
