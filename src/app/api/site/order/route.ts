import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";

const schema = z.object({ list: z.enum(["banners", "sections"]), ids: z.array(z.string().min(1)).max(100) });

/** Saves the order banners or sections appear in (ids in their new order). */
export const POST = route("menu:edit", async ({ req }) => {
  const { list, ids } = await parseBody(req, schema);
  await prisma.$transaction(async (tx) => {
    for (const [i, id] of ids.entries()) {
      if (list === "banners") await tx.siteBanner.updateMany({ where: { id }, data: { sortOrder: i + 1 } });
      else await tx.siteSection.updateMany({ where: { id }, data: { sortOrder: i + 1 } });
    }
  });
  return { ok: true };
});
