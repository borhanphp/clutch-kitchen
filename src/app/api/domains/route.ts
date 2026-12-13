import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { hostnameSchema } from "@/lib/domains";
import { addDomain, listDomains } from "@/lib/domain-ops";

export const GET = route("domains", () => listDomains());

export const POST = route("domains", async ({ req, session }) => {
  const { hostname } = await parseBody(req, z.object({ hostname: hostnameSchema }));
  const domain = await addDomain(hostname);
  await audit({ userId: session.user.id, action: "domain.add", entity: "Domain", entityId: domain.id, branchId: null, summary: `Added domain ${hostname}` });
  return NextResponse.json(domain, { status: 201 });
});
