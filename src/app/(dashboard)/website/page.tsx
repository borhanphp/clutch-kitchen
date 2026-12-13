import { redirect } from "next/navigation";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { requireTenant, ROOT_DOMAIN } from "@/lib/tenant";
import { planAllows } from "@/lib/plans";
import { getSettings } from "@/lib/settings";
import { titled } from "@/lib/i18n-server";
import { WebsiteClient } from "./website-client";

export const generateMetadata = titled("Website");
export const dynamic = "force-dynamic";

/** Where restaurants' websites live (the restaurant-website app): {ORDER_SITE_URL}/{slug}. */
const ORDER_SITE_URL = (process.env.ORDER_SITE_URL || `https://order.${ROOT_DOMAIN}`).replace(/\/+$/, "");

export default async function WebsitePage() {
  await requireCapability("menu:edit");
  const tenant = await requireTenant();
  if (!planAllows(tenant.plan, "storefront")) redirect("/dashboard");
  const [settings, banners, sections, categories] = await Promise.all([
    getSettings(),
    prisma.siteBanner.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, imageId: true, title: true, subtitle: true, buttonText: true, link: true, active: true },
    }),
    prisma.siteSection.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, title: true, subtitle: true, kind: true, categoryId: true, itemIds: true, layout: true, active: true },
    }),
    prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        // What the website can show: dishes on the menu, not set meals (the website does not sell those yet).
        items: {
          where: { archived: false, comboSlots: { none: {} } },
          orderBy: { name: "asc" },
          select: { id: true, name: true, price: true, active: true, imageId: true },
        },
      },
    }),
  ]);
  return (
    <WebsiteClient
      siteUrl={`${ORDER_SITE_URL}/${tenant.slug}`}
      imageBase={`/api/public/restaurants/${tenant.slug}/images/`}
      websiteOn={settings.storefront.enabled}
      banners={banners}
      sections={sections}
      categories={categories.map((c) => ({
        id: c.id,
        name: c.name,
        items: c.items.map((i) => ({ ...i, price: Number(i.price) })),
      }))}
    />
  );
}
