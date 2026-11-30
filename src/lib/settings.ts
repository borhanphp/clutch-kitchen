import { cache } from "react";
import type { StockDeductionMode } from "@prisma/client";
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
};

function defaultTimezone() {
  const candidate = process.env.APP_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return candidate && isValidTimeZone(candidate) ? candidate : "UTC";
}

export const getSettings = cache(async (): Promise<AppSettings> => {
  const row =
    (await prisma.setting.findUnique({ where: { id: "default" } })) ??
    (await prisma.setting.upsert({
      where: { id: "default" },
      update: {},
      create: {
        id: "default",
        timezone: defaultTimezone(),
        taxRate: Number(process.env.TAX_RATE ?? "0.08"),
      },
    }));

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
  };
});
