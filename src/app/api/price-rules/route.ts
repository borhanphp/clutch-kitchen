import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { describeSpecial, priceRuleSchema, saveSpecial } from "@/lib/specials";

export const POST = route("menu:edit", async ({ req, session }) => {
  const body = await parseBody(req, priceRuleSchema);
  const rule = await prisma.$transaction(async (tx) => {
    const created = await saveSpecial(tx, null, body);
    await audit(
      {
        userId: session.user.id,
        action: "special.create",
        entity: "PriceRule",
        entityId: created.id,
        summary: `Added special ${created.name}: ${describeSpecial(body)}`,
      },
      tx,
    );
    return created;
  });
  return NextResponse.json(rule, { status: 201 });
});
