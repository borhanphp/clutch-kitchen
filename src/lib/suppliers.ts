import { z } from "zod";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();

export const supplierSchema = z.object({
  name: z.string().trim().min(1).max(80),
  contactName: optional(80),
  phone: optional(40),
  email: z
    .union([z.literal(""), z.string().trim().email()])
    .transform((v) => v || null)
    .nullable()
    .optional(),
  notes: optional(500),
});
