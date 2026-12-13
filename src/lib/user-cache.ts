import type { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// The JWT callback re-reads the user on every request so role changes and deactivations apply
// without a re-login. That lookup costs a full database round trip on every navigation, so it is
// cached briefly here. Edits made through this app clear the entry immediately; the TTL only
// bounds staleness for changes made elsewhere (another server instance, direct DB edits).
const TTL_MS = 60_000;

type FreshUser = { role: Role; active: boolean; name: string; email: string | null } | null;
type Entry = { value: FreshUser; expires: number };

const globalForCache = globalThis as unknown as { userCache: Map<string, Entry> | undefined };
const cache = (globalForCache.userCache ??= new Map<string, Entry>());

export async function getFreshUser(id: string): Promise<FreshUser> {
  const hit = cache.get(id);
  if (hit && hit.expires > Date.now()) return hit.value;

  const value = await prisma.user.findUnique({
    where: { id },
    select: { role: true, active: true, name: true, email: true },
  });
  cache.set(id, { value, expires: Date.now() + TTL_MS });
  return value;
}

export function forgetUser(id: string) {
  cache.delete(id);
}
