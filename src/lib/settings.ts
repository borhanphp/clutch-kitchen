import { cache } from "react";
import type { Setting, StockDeductionMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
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
};

function defaultTimezone() {
  const candidate = process.env.APP_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return candidate && isValidTimeZone(candidate) ? candidate : "UTC";
}

// Settings are read on almost every page but change rarely, and each read costs a database round
// trip. Keep the row in memory briefly; saving settings through the app clears it at once.
const TTL_MS = 60_000;

const globalForSettings = globalThis as unknown as {
  settingsRow: { value: Promise<Setting>; expires: number } | undefined;
};

export function forgetSettings() {
  globalForSettings.settingsRow = undefined;
}

async function fetchRow(): Promise<Setting> {
  return (
    (await prisma.setting.findUnique({ where: { id: "default" } })) ??
    (await prisma.setting.upsert({
      where: { id: "default" },
      update: {},
      create: {
        id: "default",
        timezone: defaultTimezone(),
        taxRate: Number(process.env.TAX_RATE ?? "0.08"),
      },
    }))
  );
}

function loadRow(): Promise<Setting> {
  const hit = globalForSettings.settingsRow;
  if (hit && hit.expires > Date.now()) return hit.value;

  const value = fetchRow();
  globalForSettings.settingsRow = { value, expires: Date.now() + TTL_MS };
  // Never cache a failure: the next request should try the database again.
  value.catch(() => {
    if (globalForSettings.settingsRow?.value === value) forgetSettings();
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
  };
});
