import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { removeDomain, setPrimaryDomain, verifyDomain } from "@/lib/domain-ops";

// { action: "verify" } re-checks DNS; { primary: true|false } makes it the main address or not.
const schema = z.union([z.object({ action: z.literal("verify") }), z.object({ primary: z.boolean() })]);

export const PATCH = route<{ id: string }>("domains", async ({ req, params, session }) => {
  const body = await parseBody(req, schema);
  if ("action" in body) return verifyDomain(params.id);
  await setPrimaryDomain(body.primary ? params.id : null);
  const d = await prisma.domain.findUniqueOrThrow({ where: { id: params.id }, select: { hostname: true } });
  await audit({
    userId: session.user.id,
    action: "domain.primary",
    entity: "Domain",
    entityId: params.id,
    branchId: null,
    summary: body.primary ? `Made ${d.hostname} the main address` : `${d.hostname} is no longer the main address`,
  });
  return { ok: true };
});

export const DELETE = route<{ id: string }>("domains", async ({ params, session }) => {
  const d = await prisma.domain.findUniqueOrThrow({ where: { id: params.id }, select: { hostname: true } });
  await removeDomain(params.id);
  await audit({ userId: session.user.id, action: "domain.remove", entity: "Domain", entityId: params.id, branchId: null, summary: `Removed domain ${d.hostname}` });
  return { ok: true };
});
