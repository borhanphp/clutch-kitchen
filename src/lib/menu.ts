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

export const menuItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  price: z.number().positive().max(1_000_000),
  cost: z.number().nonnegative().nullable().optional(),
  categoryId: z.string().min(1),
  active: z.boolean().optional(),
  recipes: recipeSchema.optional(),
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
