import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { assignableRoles } from "@/lib/permissions";
import { userSelect } from "@/lib/staff";
import { StaffClient } from "./staff-client";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Staff");

export default async function StaffPage() {
  const session = await requireCapability("staff");
  const users = await prisma.user.findMany({
    orderBy: [{ active: "desc" }, { createdAt: "asc" }],
    select: { ...userSelect, _count: { select: { orders: true } } },
  });

  return (
    <StaffClient
      currentUserId={session.user.id}
      assignable={assignableRoles(session.user.role)}
      users={users.map((u) => ({
        id: u.id,
        email: u.email,
        phone: u.phone,
        username: u.username,
        name: u.name,
        role: u.role,
        active: u.active,
        branchIds: u.branches.map((b) => b.branchId),
        orders: u._count.orders,
        createdAt: u.createdAt.toISOString(),
      }))}
    />
  );
}
