import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { recordUsage, recordUsageSchema } from "@/lib/usage";

export const GET = route("inventory:usage", async () =>
  prisma.usageLog.findMany({
    take: 50,
    orderBy: { createdAt: "desc" },
    include: { createdBy: { select: { name: true } } },
  }),
);

export const POST = route("inventory:usage", async ({ req, session }) => {
  const body = await parseBody(req, recordUsageSchema);
  const settings = await getSettings();
  const log = await recordUsage(body, session.user.id, settings);
  return NextResponse.json(log, { status: 201 });
});
