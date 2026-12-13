import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { branchSchema, updateBranch } from "@/lib/branches";

export const PATCH = route<{ id: string }>("branches", async ({ req, params, session }) => {
  const body = await parseBody(req, branchSchema);
  return prisma.$transaction(async (tx) => {
    const { before, after } = await updateBranch(tx, params.id, body);
    const changes: string[] = [];
    if (before.name !== after.name) changes.push(`renamed from ${before.name}`);
    if (before.code !== after.code) changes.push(`code ${before.code} → ${after.code}`);
    if (before.active !== after.active) changes.push(after.active ? "reopened" : "closed");
    if (before.acceptsOnline !== after.acceptsOnline) changes.push(after.acceptsOnline ? "online orders on" : "online orders off");
    await audit(
      {
        userId: session.user.id,
        action: "branch.update",
        entity: "Branch",
        entityId: after.id,
        branchId: after.id,
        summary: `Updated branch ${after.name}${changes.length ? `: ${changes.join(", ")}` : ""}`,
      },
      tx,
    );
    return after;
  });
});
