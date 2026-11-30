"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast";
import { Button, Card, CardHeader, Field, Input, Select, TextArea } from "@/components/ui";
import { api } from "@/lib/client-api";
import { makeFormatter } from "@/lib/format";
import type { AppSettings } from "@/lib/settings";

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

export function SettingsForm({ initial, timezones }: { initial: AppSettings; timezones: string[] }) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({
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
  });
  const [busy, setBusy] = useState(false);

  let preview = "";
  try {
    const f = makeFormatter({ currency: form.currency, locale: form.locale, timezone: form.timezone });
    preview = `${f.money(1234.5)} · ${f.dateTime(new Date())}`;
  } catch {
    preview = "Invalid combination";
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const tax = Number(form.taxPercent);
    if (!(tax >= 0 && tax <= 100)) return toast.error("Tax rate must be between 0 and 100%");
    setBusy(true);
    const res = await api("/api/settings", {
      method: "PATCH",
      body: {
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
      },
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Settings saved");
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card>
        <CardHeader title="Restaurant" description="Shown in the sidebar and on receipts." />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2">
            <Input value={form.restaurantName} onChange={(e) => setForm({ ...form, restaurantName: e.target.value })} required maxLength={80} />
          </Field>
          <Field label="Address">
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} maxLength={200} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={40} />
          </Field>
          <Field label="Receipt footer" className="sm:col-span-2">
            <TextArea rows={2} value={form.receiptFooter} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} maxLength={300} placeholder="Thank you for dining with us!" />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Money & time" description={`Preview: ${preview}`} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Currency">
            <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {[...new Set([form.currency, ...CURRENCIES])].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Number & date format">
            <Select value={form.locale} onChange={(e) => setForm({ ...form, locale: e.target.value })}>
              {LOCALES.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Time zone" hint="Defines when your business day starts and ends in reports.">
            <Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
              {timezones.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Sales tax (%)" hint="Applied after discounts. Changes affect new orders only.">
            <Input type="number" step="0.001" min="0" max="100" value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} required />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Stock" description="Recipes on menu items say how much of each ingredient one item (a plate, a piece, a glass) uses." />
        <fieldset className="mb-4">
          <legend className="mb-2 text-[13px] font-medium text-ink-2">Take ingredients out of stock</legend>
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
                  {label}
                  <span className="block text-[12.5px] text-muted">{help}</span>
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
            Allow sales when recorded stock runs out
            <span className="block text-[12.5px] text-muted">
              Off: the POS blocks orders that need more stock than recorded. On: stock can go negative until the next
              delivery or count, so service never stops because of a counting error.
            </span>
          </span>
        </label>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </Button>
      </div>
    </form>
  );
}
