import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { listSpecials } from "@/lib/specials";
import { titled } from "@/lib/i18n-server";
import { SpecialsClient } from "./specials-client";

export const generateMetadata = titled("Specials");

export const dynamic = "force-dynamic";

export default async function SpecialsPage() {
  const session = await requireCapability("menu:view");
  const [specials, categories] = await Promise.all([
    listSpecials(),
    prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        items: { where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true, price: true } },
      },
    }),
  ]);
  return (
    <SpecialsClient
      canEdit={can(session.user.role, "menu:edit")}
      specials={specials}
      categories={categories.map((c) => ({
        id: c.id,
        name: c.name,
        items: c.items.map((i) => ({ id: i.id, name: i.name, price: Number(i.price) })),
      }))}
    />
  );
}
