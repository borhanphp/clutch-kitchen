import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma, type Db, type Tx } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { isYmd, ymdToDateColumn } from "@/lib/dates";
import { HHMM, activeRules, clockIn, type PriceRuleDef } from "@/lib/price-rules";


const ymd = z
  .string()
  .refine((v) => isYmd(v), "Enter a valid date")
  .nullable()
  .optional();

export const priceRuleSchema = z
  .object({
    name: z.string().trim().min(1, "Give the special a name").max(60),
    active: z.boolean().default(true),
    days: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one day").max(7),
    start: z.string().regex(HHMM, "Enter a start time"),
    end: z.string().regex(HHMM, "Enter an end time"),
    startsOn: ymd,
    endsOn: ymd,
    type: z.enum(["PERCENT", "FIXED_PRICE"]),
    percentOff: z.number().gt(0, "Enter how much off").max(100, "Discount cannot exceed 100%").nullable().optional(),
    allItems: z.boolean().default(false),
    // Null runs in every branch.
    branchId: z.string().min(1).nullable().default(null),
    categoryIds: z.array(z.string().min(1)).max(100).default([]),
    items: z
      .array(z.object({ menuItemId: z.string().min(1), price: z.number().nonnegative().max(1_000_000).nullable().optional() }))
      .max(500)
      .default([]),
  })
  .superRefine((v, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (v.startsOn && v.endsOn && v.endsOn < v.startsOn) issue("The end date is before the start date");
    if (v.type === "PERCENT") {
      if (!v.percentOff) issue("Enter how much off");
      if (!v.allItems && !v.categoryIds.length && !v.items.length) issue("Pick what the special covers");
    } else {
      if (!v.items.length) issue("Add at least one item with its special price");
      if (v.items.some((i) => i.price == null)) issue("Enter a special price for each item");
    }
  });

export type PriceRuleInput = z.infer<typeof priceRuleSchema>;

const include = { targets: true } satisfies Prisma.PriceRuleInclude;
type RuleRow = Prisma.PriceRuleGetPayload<{ include: typeof include }>;

export function toDef(r: RuleRow): PriceRuleDef {
  return {
    id: r.id,
    name: r.name,
    days: r.days,
    start: r.startTime,
    end: r.endTime,
    startsOn: r.startsOn ? r.startsOn.toISOString().slice(0, 10) : null,
    endsOn: r.endsOn ? r.endsOn.toISOString().slice(0, 10) : null,
    type: r.type,
    percentOff: Number(r.percentOff ?? 0),
    allItems: r.allItems,
    categoryIds: r.targets.flatMap((t) => (t.categoryId ? [t.categoryId] : [])),
    items: r.targets.flatMap((t) => (t.menuItemId ? [{ menuItemId: t.menuItemId, price: t.price == null ? null : Number(t.price) }] : [])),
  };
}

/** Every special switched on in this branch (running now or not): the branch's own and the organization-wide ones. */
export async function enabledSpecials(branchId: string, db: Db = prisma) {
  const rows = await db.priceRule.findMany({
    where: { active: true, OR: [{ branchId: null }, { branchId }] },
    include,
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toDef);
}

/** Specials running in this branch at this moment on the restaurant's clock. */
export async function runningSpecials(db: Db, timeZone: string, branchId: string, at = new Date()) {
  return activeRules(await enabledSpecials(branchId, db), clockIn(timeZone, at));
}

export async function listSpecials() {
  const rows = await prisma.priceRule.findMany({
    include: { ...include, branch: { select: { id: true, name: true } } },
    orderBy: [{ active: "desc" }, { createdAt: "asc" }],
  });
  return rows.map((r) => ({ ...toDef(r), active: r.active, branchId: r.branchId, branchName: r.branch?.name ?? null }));
}

async function checkTargets(tx: Tx, input: PriceRuleInput) {
  if (input.branchId && !(await tx.branch.count({ where: { id: input.branchId } }))) {
    throw new ApiError(400, "That branch no longer exists. Refresh the page.");
  }
  const itemIds = [...new Set(input.items.map((i) => i.menuItemId))];
  if (itemIds.length !== input.items.length) throw new ApiError(400, "Each item can only be listed once");
  const categoryIds = [...new Set(input.categoryIds)];
  const [items, cats] = await Promise.all([
    itemIds.length ? tx.menuItem.count({ where: { id: { in: itemIds } } }) : 0,
    categoryIds.length ? tx.category.count({ where: { id: { in: categoryIds } } }) : 0,
  ]);
  if (items !== itemIds.length || cats !== categoryIds.length) {
    throw new ApiError(400, "An item or category in the special no longer exists. Refresh the page.");
  }
}

function ruleData(input: PriceRuleInput) {
  const percent = input.type === "PERCENT";
  return {
    name: input.name,
    active: input.active,
    days: [...new Set(input.days)].sort(),
    startTime: input.start,
    endTime: input.end,
    startsOn: input.startsOn ? ymdToDateColumn(input.startsOn) : null,
    endsOn: input.endsOn ? ymdToDateColumn(input.endsOn) : null,
    type: input.type,
    percentOff: percent ? (input.percentOff ?? null) : null,
    allItems: percent && input.allItems,
    branchId: input.branchId ?? null,
    targets: {
      create: [
        ...(percent && !input.allItems ? [...new Set(input.categoryIds)].map((categoryId) => ({ categoryId })) : []),
        ...(percent && input.allItems
          ? []
          : input.items.map((i) => ({ menuItemId: i.menuItemId, price: percent ? null : (i.price ?? null) }))),
      ],
    },
  };
}

export async function saveSpecial(tx: Tx, id: string | null, input: PriceRuleInput) {
  await checkTargets(tx, input);
  if (!id) return tx.priceRule.create({ data: ruleData(input) });
  const exists = await tx.priceRule.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw new ApiError(404, "Special not found");
  await tx.priceRuleTarget.deleteMany({ where: { ruleId: id } });
  return tx.priceRule.update({ where: { id }, data: ruleData(input) });
}

/** One-line description for the audit log, e.g. "20% off, days 1,2,3 16:00–19:00". */
export function describeSpecial(input: PriceRuleInput) {
  const what =
    input.type === "PERCENT"
      ? `${input.percentOff}% off ${input.allItems ? "everything" : `${input.categoryIds.length} categories, ${input.items.length} items`}`
      : `special prices on ${input.items.length} items`;
  return `${what}, days ${input.days.join(",")} ${input.start}–${input.end}${input.active ? "" : " (off)"}`;
}
