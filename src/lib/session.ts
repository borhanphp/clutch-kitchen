import { cache } from "react";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { can, type Capability } from "@/lib/permissions";
import { getTenant } from "@/lib/tenant";

/** The signed-in user, only if their account belongs to the organization of this domain. */
export const getSession = cache(async () => {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !session.user.active) return null;
  const tenant = await getTenant();
  if (!tenant || tenant.id !== session.user.orgId) return null;
  return session;
});

export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function requireCapability(capability: Capability) {
  const session = await requireSession();
  if (!can(session.user.role, capability)) redirect("/dashboard");
  return session;
}
