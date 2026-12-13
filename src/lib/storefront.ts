import { prisma } from "@/lib/prisma";
import { getSettings, type AppSettings } from "@/lib/settings";
import { getTenant, type Tenant } from "@/lib/tenant";
import { isReadOnly, planAllows } from "@/lib/plans";
import { availableIn, branchOverrides, priceIn } from "@/lib/branch-menu";
import { enabledSpecials } from "@/lib/specials";
import { activeRules, clockIn, priceNow } from "@/lib/price-rules";

// The public ordering site on a restaurant's own domain (Standard and Premium plans).

export type StorefrontState =
  | { open: true; tenant: Tenant; settings: AppSettings }
  | { open: false; reason: "no-tenant" | "plan" | "disabled" | "suspended"; tenant: Tenant | null };

/** Whether this domain's restaurant takes online orders at all. */
export async function storefrontState(): Promise<StorefrontState> {
  const tenant = await getTenant();
  if (!tenant) return { open: false, reason: "no-tenant", tenant: null };
  if (!planAllows(tenant.plan, "storefront")) return { open: false, reason: "plan", tenant };
  if (isReadOnly(tenant.status)) return { open: false, reason: "suspended", tenant };
  const settings = await getSettings();
  if (!settings.storefront.enabled || (!settings.storefront.pickup && !settings.storefront.delivery)) {
    return { open: false, reason: "disabled", tenant };
  }
  return { open: true, tenant, settings };
}

export async function onlineBranches() {
  return prisma.branch.findMany({
    where: { active: true, acceptsOnline: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, address: true, phone: true },
  });
}

export type StorefrontItem = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  // Before a running special, when one applies.
  regularPrice: number | null;
  specialName: string | null;
  // The dish's photo (a SiteImage id), shown on the restaurant website.
  imageId: string | null;
  modifiers: { id: string; name: string; kind: "ADD" | "REMOVE"; price: number }[];
};

/** One branch's menu as a guest sees it: sold there, not a set meal, at the price charged right now. */
export async function storefrontMenu(branchId: string, settings: AppSettings) {
  const [categories, overrides, specials] = await Promise.all([
    prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        items: {
          where: { active: true, archived: false, comboSlots: { none: {} } },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            description: true,
            price: true,
            categoryId: true,
            imageId: true,
            modifiers: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true, kind: true, price: true } },
          },
        },
      },
    }),
    branchOverrides(branchId),
    enabledSpecials(branchId),
  ]);
  const running = activeRules(specials, clockIn(settings.timezone, new Date()));
  return categories
    .map((c) => ({
      id: c.id,
      name: c.name,
      items: c.items
        .filter((i) => availableIn(overrides.get(i.id)))
        .map((i): StorefrontItem => {
          const list = priceIn(Number(i.price), overrides.get(i.id));
          const now = priceNow({ id: i.id, categoryId: i.categoryId, price: list }, running);
          return {
            id: i.id,
            name: i.name,
            description: i.description,
            price: now.price,
            regularPrice: now.special ? list : null,
            specialName: now.special?.name ?? null,
            imageId: i.imageId,
            modifiers: i.modifiers.map((m) => ({ id: m.id, name: m.name, kind: m.kind, price: Number(m.price) })),
          };
        }),
    }))
    .filter((c) => c.items.length > 0);
}
