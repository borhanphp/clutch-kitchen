"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast";
import { Button, Card, CardHeader, Field, Input, Select, TextArea } from "@/components/ui";
import { api } from "@/lib/client-api";
import { makeFormatter } from "@/lib/format";
import type { AppSettings } from "@/lib/settings";
import { LANGUAGES, type Lang } from "@/lib/i18n";
import { useT } from "@/components/i18n-provider";
import { ThemePicker } from "@/components/theme-picker";

const CURRENCIES = ["USD", "EUR", "GBP", "BDT", "INR", "PKR", "AED", "SAR", "CAD", "AUD", "SGD", "MYR", "JPY"];
const LOCALES = [
  ["en-US", "English (US)"],
  ["en-GB", "English (UK)"],
  ["en-IN", "English (India)"],
  ["bn-BD", "Bengali (Bangladesh)"],
  ["de-DE", "German"],
  ["fr-FR", "French"],
  ["es-ES", "Spanish"],
  ["ar-AE", "Arabic (UAE)"],
];

export function SettingsForm({
  initial,
  timezones,
  storefront,
}: {
  initial: AppSettings;
  timezones: string[];
  // null when the package has no online ordering.
  storefront: { url: string } | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const [form, setForm] = useState({
    language: initial.language as Lang,
    restaurantName: initial.restaurantName,
    address: initial.address ?? "",
    phone: initial.phone ?? "",
    currency: initial.currency,
    locale: initial.locale,
    timezone: initial.timezone,
    taxPercent: String(+(initial.taxRate * 100).toFixed(4)),
    receiptFooter: initial.receiptFooter ?? "",
    allowNegativeStock: initial.allowNegativeStock,
    stockDeductionMode: initial.stockDeductionMode,
    requireShift: initial.requireShift,
    loyaltyEnabled: initial.loyaltyEnabled,
    loyaltySpendPerPoint: String(initial.loyaltySpendPerPoint),
    loyaltyPointValue: String(initial.loyaltyPointValue),
    loyaltyMinRedeem: String(initial.loyaltyMinRedeem),
    expiryWarnDays: String(initial.expiryWarnDays),
    storefrontEnabled: initial.storefront.enabled,
    storefrontPickup: initial.storefront.pickup,
    storefrontDelivery: initial.storefront.delivery,
    deliveryFee: String(initial.storefront.deliveryFee),
    minOrder: String(initial.storefront.minOrder),
    storefrontNotice: initial.storefront.notice ?? "",
  });
  const [busy, setBusy] = useState(false);

  let preview = "";
  try {
    const f = makeFormatter({ currency: form.currency, locale: form.locale, timezone: form.timezone });
    preview = `${f.money(1234.5)} · ${f.dateTime(new Date())}`;
  } catch {
    preview = t("Invalid combination");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const tax = Number(form.taxPercent);
    if (!(tax >= 0 && tax <= 100)) return toast.error(t("Tax rate must be between 0 and 100%"));
    if (!(Number(form.loyaltySpendPerPoint) > 0) || !(Number(form.loyaltyPointValue) > 0)) {
      return toast.error(t("Loyalty amounts must be above zero"));
    }
    setBusy(true);
    const res = await api("/api/settings", {
      method: "PATCH",
      body: {
        language: form.language,
        restaurantName: form.restaurantName,
        address: form.address,
        phone: form.phone,
        currency: form.currency,
        locale: form.locale,
        timezone: form.timezone,
        taxRate: tax / 100,
        receiptFooter: form.receiptFooter,
        allowNegativeStock: form.allowNegativeStock,
        stockDeductionMode: form.stockDeductionMode,
        requireShift: form.requireShift,
        loyaltyEnabled: form.loyaltyEnabled,
        loyaltySpendPerPoint: Number(form.loyaltySpendPerPoint),
        loyaltyPointValue: Number(form.loyaltyPointValue),
        loyaltyMinRedeem: Math.max(Math.round(Number(form.loyaltyMinRedeem) || 0), 0),
        expiryWarnDays: Math.min(Math.max(Math.round(Number(form.expiryWarnDays) || 0), 0), 60),
        ...(storefront
          ? {
              storefrontEnabled: form.storefrontEnabled,
              storefrontPickup: form.storefrontPickup,
              storefrontDelivery: form.storefrontDelivery,
              deliveryFee: Math.max(Number(form.deliveryFee) || 0, 0),
              minOrder: Math.max(Number(form.minOrder) || 0, 0),
              storefrontNotice: form.storefrontNotice,
            }
          : {}),
      },
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Settings saved"));
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card>
        <CardHeader title={t("Language & appearance")} />
        <div className="grid gap-5 md:grid-cols-2">
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">{t("Language")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {LANGUAGES.map((l) => (
                <label
                  key={l.id}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-3 text-[13px] font-medium ${form.language === l.id ? "border-ink bg-sunken/50" : "border-line"}`}
                >
                  <input
                    type="radio"
                    name="language"
                    value={l.id}
                    checked={form.language === l.id}
                    onChange={() => setForm({ ...form, language: l.id })}
                    className="size-4 accent-ink"
                  />
                  {l.label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">
              {t("For every staff member. Applied when you save. For Bangla digits, also set Number & date format to Bengali (Bangladesh).")}
            </p>
          </fieldset>
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ink-2">{t("Theme")}</p>
            <ThemePicker />
            <p className="mt-1 text-xs text-muted">{t("Applies right away and is saved on this device only. Staff can change it from the sidebar or My account.")}</p>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title={t("Restaurant")} description={t("Shown in the sidebar and on receipts.")} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Name")} className="sm:col-span-2">
            <Input value={form.restaurantName} onChange={(e) => setForm({ ...form, restaurantName: e.target.value })} required maxLength={80} />
          </Field>
          <Field label={t("Address")}>
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} maxLength={200} />
          </Field>
          <Field label={t("Phone")}>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={40} />
          </Field>
          <Field label={t("Receipt footer")} className="sm:col-span-2">
            <TextArea rows={2} value={form.receiptFooter} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} maxLength={300} placeholder={t("Thank you for dining with us!")} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title={t("Money & time")} description={t("Preview: {value}", { value: preview })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Currency")}>
            <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {[...new Set([form.currency, ...CURRENCIES])].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Number & date format")}>
            <Select value={form.locale} onChange={(e) => setForm({ ...form, locale: e.target.value })}>
              {LOCALES.map(([id, label]) => (
                <option key={id} value={id}>
                  {t(label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Time zone")} hint={t("Defines when your business day starts and ends in reports.")}>
            <Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
              {timezones.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Sales tax (%)")} hint={t("Applied after discounts. Changes affect new orders only.")}>
            <Input type="number" step="0.001" min="0" max="100" value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} required />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title={t("Stock")} description={t("Recipes on menu items say how much of each ingredient one item (a plate, a piece, a glass) uses.")} />
        <fieldset className="mb-4">
          <legend className="mb-2 text-[13px] font-medium text-ink-2">{t("Take ingredients out of stock")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["POS", "Automatically on each POS sale", "Selling 5 of an item with 250 g meat each deducts 1.25 kg straight away. Use Manual usage only for items not sold through the POS."],
                ["MANUAL", "Manually by entered quantity", "POS sales do not touch stock. Staff enter how many of each item were made on the Manual usage page, and stock is deducted from that."],
              ] as const
            ).map(([value, label, help]) => (
              <label
                key={value}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${form.stockDeductionMode === value ? "border-ink bg-sunken/50" : "border-line"}`}
              >
                <input
                  type="radio"
                  name="stockDeductionMode"
                  value={value}
                  checked={form.stockDeductionMode === value}
                  onChange={() => setForm({ ...form, stockDeductionMode: value })}
                  className="mt-0.5 size-4 accent-ink"
                />
                <span>
                  {t(label)}
                  <span className="block text-[12.5px] text-muted">{t(help)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={form.allowNegativeStock}
            onChange={(e) => setForm({ ...form, allowNegativeStock: e.target.checked })}
            className="mt-0.5 size-4 accent-ink"
          />
          <span>
            {t("Allow sales when recorded stock runs out")}
            <span className="block text-[12.5px] text-muted">
              {t("Off: the POS blocks orders that need more stock than recorded. On: stock can go negative until the next delivery or count, so service never stops because of a counting error.")}
            </span>
          </span>
        </label>
        <Field label={t("Warn about expiry")} hint={t("Stock expiring within this many days is flagged on the dashboard and inventory.")} className="mt-4 max-w-[220px]">
          <Input
            type="number"
            min="0"
            max="60"
            step="1"
            value={form.expiryWarnDays}
            onChange={(e) => setForm({ ...form, expiryWarnDays: e.target.value })}
            className="num"
          />
        </Field>
      </Card>

      <Card>
        <CardHeader title={t("Cash drawer")} description={t("Cashiers open a shift with the cash in the drawer and close it with a count, so you can see if any money is missing.")} />
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={form.requireShift}
            onChange={(e) => setForm({ ...form, requireShift: e.target.checked })}
            className="mt-0.5 size-4 accent-ink"
          />
          <span>
            {t("Require an open shift to take payments")}
            <span className="block text-[12.5px] text-muted">
              {t("On: the POS will not charge until the cashier opens a shift. Off: shifts are optional; payments taken without one are not on any drawer report.")}
            </span>
          </span>
        </label>
      </Card>

      <Card>
        <CardHeader title={t("Loyalty points")} description={t("Guests saved at the till earn points on what they spend and can pay with them later.")} />
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={form.loyaltyEnabled}
            onChange={(e) => setForm({ ...form, loyaltyEnabled: e.target.checked })}
            className="mt-0.5 size-4 accent-ink"
          />
          <span>{t("Turn on loyalty points")}</span>
        </label>
        {form.loyaltyEnabled ? (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Field label={t("Spend for 1 point")} hint={t("Counted on the bill after discounts, before tax and tip.")}>
                <Input type="number" min="0" step="any" value={form.loyaltySpendPerPoint} onChange={(e) => setForm({ ...form, loyaltySpendPerPoint: e.target.value })} />
              </Field>
              <Field label={t("1 point is worth")} hint={t("Taken off the bill when points are used.")}>
                <Input type="number" min="0" step="any" value={form.loyaltyPointValue} onChange={(e) => setForm({ ...form, loyaltyPointValue: e.target.value })} />
              </Field>
              <Field label={t("Fewest points to use")} hint={t("0: any amount.")}>
                <Input type="number" min="0" step="1" value={form.loyaltyMinRedeem} onChange={(e) => setForm({ ...form, loyaltyMinRedeem: e.target.value })} />
              </Field>
            </div>
            {Number(form.loyaltySpendPerPoint) > 0 && Number(form.loyaltyPointValue) > 0 ? (
              <p className="mt-3 text-[13px] text-muted">
                {t("A guest spending {spend} earns {points} points, worth {value} off a later bill ({pct} back).", {
                  spend: String(Number(form.loyaltySpendPerPoint) * 10),
                  points: "10",
                  value: String(Math.round(Number(form.loyaltyPointValue) * 10 * 100) / 100),
                  pct: `${+((Number(form.loyaltyPointValue) / Number(form.loyaltySpendPerPoint)) * 100).toFixed(2)}%`,
                })}
              </p>
            ) : null}
          </>
        ) : null}
      </Card>

      {storefront ? (
        <Card>
          <CardHeader
            title={t("Online ordering")}
            description={t("Guests order from {url}. Orders wait on the Online orders page until you accept them; they pay on delivery or pickup.", { url: storefront.url })}
          />
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" checked={form.storefrontEnabled} onChange={(e) => setForm({ ...form, storefrontEnabled: e.target.checked })} className="mt-0.5 size-4 accent-ink" />
            <span>
              {t("Take orders on the website")}
              <span className="block text-[12.5px] text-muted">{t("Off: the address opens the staff sign-in instead.")}</span>
            </span>
          </label>
          {form.storefrontEnabled ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.storefrontDelivery} onChange={(e) => setForm({ ...form, storefrontDelivery: e.target.checked })} className="size-4 accent-ink" />
                {t("Delivery")}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.storefrontPickup} onChange={(e) => setForm({ ...form, storefrontPickup: e.target.checked })} className="size-4 accent-ink" />
                {t("Pickup")}
              </label>
              <Field label={t("Delivery fee")}>
                <Input type="number" min="0" step="any" value={form.deliveryFee} onChange={(e) => setForm({ ...form, deliveryFee: e.target.value })} />
              </Field>
              <Field label={t("Minimum order")} hint={t("Before tax and delivery. 0: no minimum.")}>
                <Input type="number" min="0" step="any" value={form.minOrder} onChange={(e) => setForm({ ...form, minOrder: e.target.value })} />
              </Field>
              <Field label={t("Notice at the top of the page")} className="sm:col-span-2">
                <Input value={form.storefrontNotice} onChange={(e) => setForm({ ...form, storefrontNotice: e.target.value })} maxLength={200} placeholder={t("e.g. Free delivery within 3 km")} />
              </Field>
            </div>
          ) : null}
        </Card>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? t("Saving…") : t("Save settings")}
        </Button>
      </div>
    </form>
  );
}
