import { z } from "zod";
import { ApiError } from "@/lib/api";
import { prisma, type Db } from "@/lib/prisma";
import type { StorefrontItem } from "@/lib/storefront";

// What the restaurant website's home page shows above the full menu: banner slides at the top and rows
// of dishes ("Chef's picks", "Today's deals"). Managed on the Website page; read by the public API.

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => v || null);

/** Where a banner's button goes: the menu, a menu category or one dish. */
export const LINK = /^(menu|category:[a-z0-9]{8,40}|dish:[a-z0-9]{8,40})$/;

export const bannerSchema = z.object({
  imageId: z.string().min(1, "Choose a picture"),
  title: text(80),
  subtitle: text(160),
  buttonText: text(30),
  link: z.string().regex(LINK, "Choose where the button goes").default("menu"),
  active: z.boolean().default(true),
});

export const sectionSchema = z
  .object({
    title: z.string().trim().min(1, "Give the section a title").max(60),
    subtitle: text(120),
    kind: z.enum(["PICKED", "CATEGORY", "SPECIALS", "POPULAR"]),
    categoryId: z.string().min(1).nullable().optional(),
    itemIds: z.array(z.string().min(1)).max(40).default([]),
    layout: z.enum(["ROW", "GRID"]).default("ROW"),
    active: z.boolean().default(true),
  })
  .superRefine((s, ctx) => {
    if (s.kind === "PICKED" && s.itemIds.length === 0) {
      ctx.addIssue({ code: "custom", path: ["itemIds"], message: "Pick at least one dish" });
    }
    if (s.kind === "CATEGORY" && !s.categoryId) {
      ctx.addIssue({ code: "custom", path: ["categoryId"], message: "Choose a category" });
    }
  });

export type BannerInput = z.infer<typeof bannerSchema>;
export type SectionInput = z.infer<typeof sectionSchema>;

/** Rejects ids from another restaurant (the scoped client only finds this one's rows). */
export async function assertImage(db: Db, imageId: string) {
  const found = await db.siteImage.count({ where: { id: imageId } });
  if (!found) throw new ApiError(400, "That picture is no longer there. Upload it again.");
}

export async function assertLink(db: Db, link: string) {
  const [kind, id] = link.split(":");
  if (kind === "category" && !(await db.category.count({ where: { id } }))) {
    throw new ApiError(400, "That category no longer exists. Choose where the button goes again.");
  }
  if (kind === "dish" && !(await db.menuItem.count({ where: { id, archived: false } }))) {
    throw new ApiError(400, "That dish is no longer on the menu. Choose where the button goes again.");
  }
}

/** Keeps the section's own fields consistent with its kind, and checks its dishes and category. */
export async function sectionData(db: Db, s: SectionInput) {
  const itemIds = s.kind === "PICKED" ? [...new Set(s.itemIds)] : [];
  if (itemIds.length) {
    const found = await db.menuItem.count({ where: { id: { in: itemIds }, archived: false } });
    if (found !== itemIds.length) throw new ApiError(400, "A dish in this section is no longer on the menu. Pick the dishes again.");
  }
  const categoryId = s.kind === "CATEGORY" ? (s.categoryId ?? null) : null;
  if (categoryId && !(await db.category.count({ where: { id: categoryId } }))) {
    throw new ApiError(400, "That category no longer exists. Choose another.");
  }
  return { title: s.title, subtitle: s.subtitle, kind: s.kind, layout: s.layout, active: s.active, itemIds, categoryId };
}

/** Pictures nobody uses any more: removed banners, replaced photos, uploads never saved. */
export async function removeUnusedImages(db: Db, olderThan = new Date(Date.now() - 24 * 60 * 60 * 1000)) {
  await db.siteImage.deleteMany({
    where: { createdAt: { lt: olderThan }, banners: { none: {} }, menuItems: { none: {} } },
  });
}

// ── The public home page ─────────────────────────────────────────────────────────────────────────────

export type HomeBanner = {
  id: string;
  imageId: string;
  width: number;
  height: number;
  title: string | null;
  subtitle: string | null;
  buttonText: string | null;
  link: string;
};

export type HomeSection = {
  id: string;
  title: string;
  subtitle: string | null;
  kind: "PICKED" | "CATEGORY" | "SPECIALS" | "POPULAR";
  /** For a CATEGORY section: its category, so the website can link to it in the full menu. */
  categoryId: string | null;
  layout: "ROW" | "GRID";
  itemIds: string[];
};

const POPULAR_DAYS = 30;
const AUTO_LIMIT = 12;

/** Best sellers of one branch over the last 30 days, most sold first. */
async function bestSellers(branchId: string) {
  const since = new Date(Date.now() - POPULAR_DAYS * 24 * 60 * 60 * 1000);
  const rows = await prisma.orderItem.groupBy({
    by: ["menuItemId"],
    where: { voidedAt: null, order: { branchId, status: "COMPLETED", createdAt: { gte: since } } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: "desc" } },
    take: 40,
  });
  return rows.map((r) => r.menuItemId).filter((id): id is string => Boolean(id));
}

/**
 * The banners and sections of one branch's home page. Sections list only dishes on that branch's menu
 * right now (menu: the storefront menu), and a section with none is left out.
 */
export async function siteHome(branchId: string | null, menu: { id: string; items: StorefrontItem[] }[]) {
  const [banners, sections] = await Promise.all([
    prisma.siteBanner.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        title: true,
        subtitle: true,
        buttonText: true,
        link: true,
        image: { select: { id: true, width: true, height: true } },
      },
    }),
    prisma.siteSection.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
  ]);
  const onMenu = new Map(menu.flatMap((c) => c.items.map((i) => [i.id, i] as const)));
  const needsPopular = branchId && sections.some((s) => s.kind === "POPULAR");
  const popular = needsPopular ? await bestSellers(branchId) : [];

  const home: HomeSection[] = sections
    .map((s) => {
      let ids: string[];
      if (s.kind === "PICKED") ids = s.itemIds;
      else if (s.kind === "CATEGORY") ids = menu.find((c) => c.id === s.categoryId)?.items.map((i) => i.id) ?? [];
      else if (s.kind === "SPECIALS") ids = [...onMenu.values()].filter((i) => i.specialName).map((i) => i.id).slice(0, AUTO_LIMIT);
      else ids = popular.filter((id) => onMenu.has(id)).slice(0, AUTO_LIMIT);
      return {
        id: s.id,
        title: s.title,
        subtitle: s.subtitle,
        kind: s.kind,
        categoryId: s.kind === "CATEGORY" ? s.categoryId : null,
        layout: s.layout,
        itemIds: ids.filter((id) => onMenu.has(id)),
      };
    })
    .filter((s) => s.itemIds.length > 0);

  return {
    banners: banners.map(
      (b): HomeBanner => ({
        id: b.id,
        imageId: b.image.id,
        width: b.image.width,
        height: b.image.height,
        title: b.title,
        subtitle: b.subtitle,
        buttonText: b.buttonText,
        link: b.link,
      }),
    ),
    sections: home,
  };
}
