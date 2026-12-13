import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { branchSelect } from "@/lib/branches";
import { titled } from "@/lib/i18n-server";
import { BranchesClient } from "./branches-client";

export const generateMetadata = titled("Branches");

export default async function BranchesPage() {
  await requireCapability("branches");
  const branches = await prisma.branch.findMany({
    orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    select: { ...branchSelect, _count: { select: { users: true } } },
  });
  return (
    <BranchesClient
      branches={branches.map(({ _count, createdAt, ...b }) => ({ ...b, staff: _count.users, createdAt: createdAt.toISOString() }))}
    />
  );
}
