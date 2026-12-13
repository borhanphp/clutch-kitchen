import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { describeChanges } from "@/lib/audit-diff";
import { sectionData, sectionSchema } from "@/lib/site-content";

const KEYS = ["title", "subtitle", "kind", "layout", "active", "categoryId"] as const;

export const PATCH = route<{ id: string }>("menu:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, sectionSchema);
  const before = await prisma.siteSection.findUniqueOrThrow({ where: { id: params.id } });
  const data = await sectionData(prisma, body);
  const section = await prisma.siteSection.update({ where: { id: params.id }, data });
  const dishes = before.itemIds.join() !== section.itemIds.join() ? `dishes: ${before.itemIds.length} → ${section.itemIds.length}` : "";
  const changes = [describeChanges(before, section, [...KEYS]), dishes].filter(Boolean).join("; ");
  await audit({
    userId: session.user.id,
    action: "site.section.update",
    entity: "SiteSection",
    entityId: section.id,
    summary: `Edited the website section ${section.title}: ${changes || "no changes"}`,
  });
  return section;
});

export const DELETE = route<{ id: string }>("menu:edit", async ({ params, session }) => {
  const section = await prisma.siteSection.delete({ where: { id: params.id } });
  await audit({
    userId: session.user.id,
    action: "site.section.delete",
    entity: "SiteSection",
    entityId: section.id,
    summary: `Removed the website section ${section.title}`,
  });
  return { ok: true };
});
