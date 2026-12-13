import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { sectionData, sectionSchema } from "@/lib/site-content";

export const POST = route("menu:edit", async ({ req, session }) => {
  const body = await parseBody(req, sectionSchema);
  const data = await sectionData(prisma, body);
  const last = await prisma.siteSection.aggregate({ _max: { sortOrder: true } });
  const section = await prisma.siteSection.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  await audit({
    userId: session.user.id,
    action: "site.section.create",
    entity: "SiteSection",
    entityId: section.id,
    summary: `Added the website section ${section.title}`,
  });
  return NextResponse.json(section, { status: 201 });
});
