import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { assertImage } from "@/lib/site-content";

const schema = z.object({ menuItemId: z.string().min(1), imageId: z.string().min(1).nullable() });

/** Sets or removes a dish's photo on the website. */
export const PUT = route("menu:edit", async ({ req, session }) => {
  const { menuItemId, imageId } = await parseBody(req, schema);
  if (imageId) await assertImage(prisma, imageId);
  const item = await prisma.menuItem.update({ where: { id: menuItemId }, data: { imageId }, select: { id: true, name: true } });
  await audit({
    userId: session.user.id,
    action: "menu.photo",
    entity: "MenuItem",
    entityId: item.id,
    summary: imageId ? `Set the website photo of ${item.name}` : `Removed the website photo of ${item.name}`,
  });
  return { ok: true };
});
