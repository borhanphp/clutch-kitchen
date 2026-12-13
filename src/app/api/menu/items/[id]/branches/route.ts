import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { branchMenuSchema } from "@/lib/branch-menu";
import { canUseBranch } from "@/lib/branch";

const schema = z.object({
  branches: z.array(branchMenuSchema.extend({ branchId: z.string().min(1) })).min(1).max(200),
});

/** Sets where a menu item is sold and at what price, branch by branch. */
export const PUT = route<{ id: string }>("menu:edit", async ({ req, params, session }) => {
  const { branches } = await parseBody(req, schema);
  for (const b of branches) {
    if (!(await canUseBranch(b.branchId))) throw new ApiError(403, "You can only change your own branches");
  }
  return prisma.$transaction(async (tx) => {
    const item = await tx.menuItem.findUnique({ where: { id: params.id }, select: { id: true, name: true } });
    if (!item) throw new ApiError(404, "Menu item not found");
    const known = await tx.branch.findMany({ where: { id: { in: branches.map((b) => b.branchId) } }, select: { id: true, name: true } });
    if (known.length !== new Set(branches.map((b) => b.branchId)).size) throw new ApiError(400, "A branch no longer exists. Refresh the page.");

    const notes: string[] = [];
    for (const b of branches) {
      const key = { branchId_menuItemId: { branchId: b.branchId, menuItemId: item.id } };
      // The default (sold at the menu price) needs no row.
      if (b.available && b.price == null) {
        await tx.branchMenuItem.deleteMany({ where: { branchId: b.branchId, menuItemId: item.id } });
      } else {
        await tx.branchMenuItem.upsert({
          where: key,
          create: { branchId: b.branchId, menuItemId: item.id, available: b.available, price: b.price },
          update: { available: b.available, price: b.price },
        });
      }
      const name = known.find((k) => k.id === b.branchId)!.name;
      notes.push(`${name}: ${b.available ? (b.price == null ? "menu price" : b.price.toFixed(2)) : "not sold"}`);
    }
    await audit(
      { userId: session.user.id, action: "menu.branches", entity: "MenuItem", entityId: item.id, branchId: null, summary: `${item.name} by branch: ${notes.join("; ")}` },
      tx,
    );
    return { ok: true };
  });
});
