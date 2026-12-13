import { z } from "zod";
import { StockDeductionMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, parseBody, route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { describeChanges } from "@/lib/audit-diff";
import { isValidTimeZone } from "@/lib/dates";
import { forgetSettings, getSettings } from "@/lib/settings";
import { currentOrgId, requireTenant } from "@/lib/tenant";
import { planAllows } from "@/lib/plans";
import { isLang } from "@/lib/i18n";

const validCurrency = (c: string) => {
  try {
    new Intl.NumberFormat("en-US", { style: "currency", currency: c });
    return /^[A-Z]{3}$/.test(c);
  } catch {
    return false;
  }
};
const validLocale = (l: string) => {
  try {
    return Intl.NumberFormat.supportedLocalesOf([l]).length > 0;
  } catch {
    return false;
  }
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();

const schema = z.object({
  restaurantName: z.string().trim().min(1).max(80).optional(),
  address: optionalText(200),
  phone: optionalText(40),
  currency: z.string().trim().toUpperCase().refine(validCurrency, "Unknown currency code").optional(),
  locale: z.string().trim().refine(validLocale, "Unsupported locale").optional(),
  timezone: z.string().trim().refine(isValidTimeZone, "Unknown time zone").optional(),
  taxRate: z.number().min(0).max(1).optional(),
  receiptFooter: optionalText(300),
  allowNegativeStock: z.boolean().optional(),
  requireShift: z.boolean().optional(),
  loyaltyEnabled: z.boolean().optional(),
  loyaltySpendPerPoint: z.number().positive("Spend per point must be above zero").max(1_000_000).optional(),
  loyaltyPointValue: z.number().positive("Point value must be above zero").max(1_000_000).optional(),
  loyaltyMinRedeem: z.number().int().min(0).max(1_000_000).optional(),
  expiryWarnDays: z.number().int().min(0).max(60).optional(),
  stockDeductionMode: z.nativeEnum(StockDeductionMode).optional(),
  language: z.string().refine(isLang, "Unsupported language").optional(),
  storefrontEnabled: z.boolean().optional(),
  storefrontPickup: z.boolean().optional(),
  storefrontDelivery: z.boolean().optional(),
  deliveryFee: z.number().min(0).max(100_000).optional(),
  minOrder: z.number().min(0).max(1_000_000).optional(),
  storefrontNotice: optionalText(200),
});

export const GET = route("settings", async () => getSettings());

export const PATCH = route("settings", async ({ req, session }) => {
  const body = await parseBody(req, schema);
  // The storefront is part of the Standard and Premium plans.
  if (body.storefrontEnabled && !planAllows((await requireTenant()).plan, "storefront")) {
    throw new ApiError(402, "Online ordering is part of the Standard and Premium packages");
  }
  await getSettings(); // makes sure this organization's row exists
  const orgId = await currentOrgId();
  const before = await prisma.setting.findUniqueOrThrow({ where: { organizationId: orgId } });
  const updated = await prisma.setting.update({ where: { organizationId: orgId }, data: body });
  await forgetSettings();
  // The form sends every field; the log names only those that changed, with old and new values.
  const changes = describeChanges(before, updated, Object.keys(body));
  if (changes) {
    await audit({
      userId: session.user.id,
      action: "settings.update",
      entity: "Setting",
      entityId: updated.id,
      summary: `Updated settings: ${changes}`,
    });
  }
  return { ...updated, taxRate: Number(updated.taxRate) };
});
