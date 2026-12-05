import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { describeSpecial, priceRuleSchema, saveSpecial } from "@/lib/specials";

// Either the whole special (from the editor) or just switching it on or off.
const patchSchema = z.union([z.object({ active: z.boolean() }).strict(), priceRuleSchema]);

export const PATCH = route<{ id: string }>("menu:edit", async ({ req, params, session }) => {
  const body = await parseBody(req, patchSchema);
  return prisma.$transaction(async (tx) => {
    if (!("name" in body)) {
      const { count } = await tx.priceRule.updateMany({ where: { id: params.id }, data: { active: body.active } });
      if (!count) throw new ApiError(404, "Special not found");
      const rule = await tx.priceRule.findUniqueOrThrow({ where: { id: params.id } });
      await audit(
        {
          userId: session.user.id,
          action: "special.update",
          entity: "PriceRule",
          entityId: rule.id,
          summary: `${body.active ? "Switched on" : "Switched off"} special ${rule.name}`,
        },
        tx,
      );
      return rule;
    }
    const rule = await saveSpecial(tx, params.id, body);
    await audit(
      {
        userId: session.user.id,
        action: "special.update",
        entity: "PriceRule",
        entityId: rule.id,
        summary: `Updated special ${rule.name}: ${describeSpecial(body)}`,
      },
      tx,
    );
    return rule;
  });
});

export const DELETE = route<{ id: string }>("menu:edit", async ({ params, session }) => {
  const rule = await prisma.priceRule.findUnique({ where: { id: params.id } });
  if (!rule) throw new ApiError(404, "Special not found");
  // Sold lines keep the special's name and the regular price, so nothing else needs it.
  await prisma.priceRule.delete({ where: { id: rule.id } });
  await audit({
    userId: session.user.id,
    action: "special.delete",
    entity: "PriceRule",
    entityId: rule.id,
    summary: `Deleted special ${rule.name}`,
  });
  return { ok: true };
});
