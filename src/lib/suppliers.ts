import { z } from "zod";
import { phoneProblem } from "@/lib/phone";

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
  phone: optional(40).superRefine((v, ctx) => {
    const problem = v ? phoneProblem(v) : null;
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  }),
  email: z
    .union([z.literal(""), z.string().trim().email()])
    .transform((v) => v || null)
    .nullable()
    .optional(),
  notes: optional(500),
  openingBalance: z.number().min(0, "Opening balance cannot be negative").max(100_000_000).optional(),
  paymentTermsDays: z.number().int().min(0).max(365).nullable().optional(),
});
