import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { getT, titled } from "@/lib/i18n-server";
import { LoginForm } from "./login-form";

export const generateMetadata = titled("Sign in");

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  if (await getSession()) redirect("/dashboard");
  const [{ callbackUrl }, settings] = await Promise.all([searchParams, getSettings()]);
  // Only allow same-origin relative redirects.
  const t = await getT();
  const safeCallback = callbackUrl?.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/dashboard";

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-ink p-12 text-on-ink lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 size-[420px] rounded-full bg-ember-500/25 blur-3xl" />
        <div className="absolute -bottom-32 left-10 size-[360px] rounded-full bg-chart-1/15 blur-3xl" />
        <p className="relative text-sm font-medium text-on-ink/70">{settings.restaurantName}</p>
        <div className="relative max-w-md">
          <h2 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.03em]">
            {t("Run the pass, not the paperwork.")}
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-on-ink/65">
            {t("Ring up orders, fire tickets to the kitchen, track every gram of stock and see real profit by the end of service.")}
          </p>
        </div>
        <div className="relative grid grid-cols-3 gap-4 text-[13px] text-on-ink/60">
          <p>
            <span className="num block text-lg text-on-ink">{t("POS")}</span>{t("split bills, tips, discounts")}
          </p>
          <p>
            <span className="num block text-lg text-on-ink">{t("Stock")}</span>{t("recipes, deliveries, waste")}
          </p>
          <p>
            <span className="num block text-lg text-on-ink">{t("P&L")}</span>{t("net of tax, COGS, expenses")}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-center px-5 py-12">
        <LoginForm
          callbackUrl={safeCallback}
          showDemo={process.env.NODE_ENV !== "production"}
        />
      </div>
    </div>
  );
}
