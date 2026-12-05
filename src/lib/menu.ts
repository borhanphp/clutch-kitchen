import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api";

export const recipeSchema = z
  .array(
    z.object({
      inventoryItemId: z.string().min(1),
      quantityUsed: z.number().positive("Recipe quantities must be above zero"),
    }),
  )
  .max(50);

export const modifierSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1, "Give each option a name").max(60),
  kind: z.enum(["ADD", "REMOVE"]),
  price: z.number().nonnegative().max(1_000_000).default(0),
  ingredients: z
    .array(
      z.object({
        inventoryItemId: z.string().min(1),
        // ADD: amount used per dish. REMOVE: ignored, the whole recipe amount is left off.
        quantity: z.number().nonnegative().default(0),
      }),
    )
    .max(20)
    .default([]),
});

export type ModifierInput = z.infer<typeof modifierSchema>;

export const comboSlotSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1, "Give each part of the set meal a name").max(40),
  quantity: z.number().int().min(1).max(20).default(1),
  options: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        extraPrice: z.number().nonnegative().max(1_000_000).default(0),
      }),
    )
    .min(1, "Pick a dish for each part of the set meal")
    .max(20),
});

export type ComboSlotInput = z.infer<typeof comboSlotSchema>;

export const menuItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  price: z.number().positive().max(1_000_000),
  cost: z.number().nonnegative().nullable().optional(),
  categoryId: z.string().min(1),
  active: z.boolean().optional(),
  recipes: recipeSchema.optional(),
  modifiers: z.array(modifierSchema).max(30).optional(),
  // Set meal parts; an empty list makes it an ordinary dish again.
  comboSlots: z.array(comboSlotSchema).max(10).optional(),
});

export async function validateRecipes(
  tx: Prisma.TransactionClient,
  recipes: z.infer<typeof recipeSchema>,
) {
  const ids = recipes.map((r) => r.inventoryItemId);
  if (new Set(ids).size !== ids.length) {
    throw new ApiError(400, "Each ingredient can only appear once in a recipe");
  }
  if (!ids.length) return;
  const found = await tx.inventoryItem.count({ where: { id: { in: ids }, archived: false } });
  if (found !== ids.length) throw new ApiError(400, "A recipe ingredient no longer exists");
}

export async function validateModifiers(tx: Prisma.TransactionClient, modifiers: ModifierInput[]) {
  const names = modifiers.map((m) => m.name.toLowerCase());
  if (new Set(names).size !== names.length) throw new ApiError(400, "Each option needs a different name");
  const ids = new Set<string>();
  for (const m of modifiers) {
    const lineIds = m.ingredients.map((i) => i.inventoryItemId);
    if (new Set(lineIds).size !== lineIds.length) {
      throw new ApiError(400, `${m.name}: each ingredient can only appear once`);
    }
    if (m.kind === "ADD" && m.ingredients.some((i) => !(i.quantity > 0))) {
      throw new ApiError(400, `${m.name}: enter how much of each ingredient it adds`);
    }
    lineIds.forEach((id) => ids.add(id));
  }
  if (!ids.size) return;
  const found = await tx.inventoryItem.count({ where: { id: { in: [...ids] }, archived: false } });
  if (found !== ids.size) throw new ApiError(400, "An option ingredient no longer exists");
}

const modifierData = (m: ModifierInput, sortOrder: number) => ({
  name: m.name,
  kind: m.kind,
  price: m.price,
  sortOrder,
  ingredients: {
    create: m.ingredients.map((i) => ({
      inventoryItemId: i.inventoryItemId,
      quantity: m.kind === "ADD" ? i.quantity : 0,
    })),
  },
});

export function createModifiersData(modifiers: ModifierInput[]) {
  return modifiers.map((m, idx) => modifierData(m, idx));
}

/**
 * Brings a menu item's options in line with the submitted list. Existing options keep their id,
 * so sold lines stay linked to them; options left out are deleted (sold lines keep their snapshot).
 */
export async function syncModifiers(tx: Prisma.TransactionClient, menuItemId: string, modifiers: ModifierInput[]) {
  const existing = await tx.modifier.findMany({ where: { menuItemId }, select: { id: true } });
  const existingIds = new Set(existing.map((m) => m.id));
  const keep = new Set(modifiers.flatMap((m) => (m.id && existingIds.has(m.id) ? [m.id] : [])));

  await tx.modifier.deleteMany({ where: { menuItemId, id: { notIn: [...keep] } } });
  for (const [idx, m] of modifiers.entries()) {
    if (m.id && keep.has(m.id)) {
      await tx.modifierIngredient.deleteMany({ where: { modifierId: m.id } });
      await tx.modifier.update({ where: { id: m.id }, data: modifierData(m, idx) });
    } else {
      await tx.modifier.create({ data: { ...modifierData(m, idx), menuItemId } });
    }
  }
}

/**
 * A set meal is built from ordinary dishes: each must exist, be on sale, and not be a set meal itself,
 * and a dish that is already part of another set meal cannot become one.
 */
export async function validateCombo(tx: Prisma.TransactionClient, comboId: string | null, slots: ComboSlotInput[]) {
  if (!slots.length) return;
  const names = slots.map((s) => s.name.toLowerCase());
  if (new Set(names).size !== names.length) throw new ApiError(400, "Each part of the set meal needs a different name");
  const ids = new Set<string>();
  for (const s of slots) {
    const optionIds = s.options.map((o) => o.menuItemId);
    if (new Set(optionIds).size !== optionIds.length) throw new ApiError(400, `${s.name}: each dish can only be listed once`);
    optionIds.forEach((id) => ids.add(id));
  }
  if (comboId && ids.has(comboId)) throw new ApiError(400, "A set meal cannot include itself");
  const dishes = await tx.menuItem.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, name: true, archived: true, _count: { select: { comboSlots: true } } },
  });
  if (dishes.length !== ids.size || dishes.some((d) => d.archived)) {
    throw new ApiError(400, "A dish in the set meal no longer exists. Refresh the page.");
  }
  const nested = dishes.find((d) => d._count.comboSlots > 0);
  if (nested) throw new ApiError(400, `${nested.name} is a set meal itself, so it cannot go inside another one`);
  if (comboId) {
    const usedIn = await tx.comboOption.findFirst({
      where: { menuItemId: comboId },
      select: { slot: { select: { combo: { select: { name: true } } } } },
    });
    if (usedIn) {
      throw new ApiError(400, `This dish is part of the set meal ${usedIn.slot.combo.name}, so it cannot be a set meal itself`);
    }
  }
}

/** Brings a set meal's parts in line with the submitted list. Parts keep their id so open tickets still match. */
export async function syncCombo(tx: Prisma.TransactionClient, comboId: string, slots: ComboSlotInput[]) {
  const existing = await tx.comboSlot.findMany({ where: { comboId }, select: { id: true } });
  const existingIds = new Set(existing.map((s) => s.id));
  const keep = new Set(slots.flatMap((s) => (s.id && existingIds.has(s.id) ? [s.id] : [])));
  await tx.comboSlot.deleteMany({ where: { comboId, id: { notIn: [...keep] } } });
  for (const [idx, s] of slots.entries()) {
    const options = {
      create: s.options.map((o, i) => ({ menuItemId: o.menuItemId, extraPrice: o.extraPrice, sortOrder: i })),
    };
    if (s.id && keep.has(s.id)) {
      await tx.comboOption.deleteMany({ where: { slotId: s.id } });
      await tx.comboSlot.update({ where: { id: s.id }, data: { name: s.name, quantity: s.quantity, sortOrder: idx, options } });
    } else {
      await tx.comboSlot.create({ data: { comboId, name: s.name, quantity: s.quantity, sortOrder: idx, options } });
    }
  }
}

/** Set meals a dish is part of, by name (to explain why it cannot be removed). */
export async function combosUsing(tx: Prisma.TransactionClient, menuItemId: string) {
  const rows = await tx.comboOption.findMany({
    where: { menuItemId },
    select: { slot: { select: { combo: { select: { name: true, archived: true } } } } },
  });
  return [...new Set(rows.filter((r) => !r.slot.combo.archived).map((r) => r.slot.combo.name))];
}
