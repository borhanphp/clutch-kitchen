import { cache } from "react";
import type { Setting, StockDeductionMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { currentOrgId } from "@/lib/tenant";
import { isValidTimeZone } from "@/lib/dates";
import { isLang, type Lang } from "@/lib/i18n";

export type AppSettings = {
  restaurantName: string;
  address: string | null;
  phone: string | null;
  currency: string;
  locale: string;
  timezone: string;
  taxRate: number;
  receiptFooter: string | null;
  allowNegativeStock: boolean;
  stockDeductionMode: StockDeductionMode;
  language: Lang;
  requireShift: boolean;
  loyaltyEnabled: boolean;
  loyaltySpendPerPoint: number;
  loyaltyPointValue: number;
  loyaltyMinRedeem: number;
  expiryWarnDays: number;
  storefront: {
    enabled: boolean;
    pickup: boolean;
    delivery: boolean;
    deliveryFee: number;
    minOrder: number;
    notice: string | null;
  };
};

function defaultTimezone() {
  const candidate = process.env.APP_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return candidate && isValidTimeZone(candidate) ? candidate : "UTC";
}

// Settings are read on almost every page but change rarely, and each read costs a database round
// trip. Keep the row in memory briefly; saving settings through the app clears it at once.
const TTL_MS = 60_000;

// One cached row per organization.
const globalForSettings = globalThis as unknown as {
  settingsRows: Map<string, { value: Promise<Setting>; expires: number }> | undefined;
};
const rows = (globalForSettings.settingsRows ??= new Map());

/** Clears the cached settings of the current organization (after they are saved). */
export async function forgetSettings() {
  rows.delete(await currentOrgId());
}

async function fetchRow(orgId: string): Promise<Setting> {
  // A new organization gets its settings row the first time anything reads it.
  return prisma.setting.upsert({
    where: { organizationId: orgId },
    update: {},
    create: { timezone: defaultTimezone(), taxRate: Number(process.env.TAX_RATE ?? "0.08") },
  });
}

async function loadRow(): Promise<Setting> {
  const orgId = await currentOrgId();
  const hit = rows.get(orgId);
  if (hit && hit.expires > Date.now()) return hit.value;

  const value = fetchRow(orgId);
  rows.set(orgId, { value, expires: Date.now() + TTL_MS });
  // Never cache a failure: the next request should try the database again.
  value.catch(() => {
    if (rows.get(orgId)?.value === value) rows.delete(orgId);
  });
  return value;
}

export const getSettings = cache(async (): Promise<AppSettings> => {
  const row = await loadRow();

  return {
    restaurantName: row.restaurantName,
    address: row.address,
    phone: row.phone,
    currency: row.currency,
    locale: row.locale,
    timezone: isValidTimeZone(row.timezone) ? row.timezone : "UTC",
    taxRate: Number(row.taxRate),
    receiptFooter: row.receiptFooter,
    allowNegativeStock: row.allowNegativeStock,
    stockDeductionMode: row.stockDeductionMode,
    language: isLang(row.language) ? row.language : "en",
    requireShift: row.requireShift,
    loyaltyEnabled: row.loyaltyEnabled,
    loyaltySpendPerPoint: Number(row.loyaltySpendPerPoint),
    loyaltyPointValue: Number(row.loyaltyPointValue),
    loyaltyMinRedeem: row.loyaltyMinRedeem,
    expiryWarnDays: row.expiryWarnDays,
    storefront: {
      enabled: row.storefrontEnabled,
      pickup: row.storefrontPickup,
      delivery: row.storefrontDelivery,
      deliveryFee: Number(row.deliveryFee),
      minOrder: Number(row.minOrder),
      notice: row.storefrontNotice,
    },
  };
});
