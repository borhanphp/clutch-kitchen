import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { ROOT_DOMAIN } from "@/lib/tenant";
import { makeT } from "@/lib/i18n";
import { titled } from "@/lib/i18n-server";
import { I18nProvider } from "@/components/i18n-provider";
import { LoginForm } from "./login-form";

export const generateMetadata = titled("Sign in");

// The marketing website (../website), linked from the sign-in page.
const WEBSITE_URL = process.env.WEBSITE_URL || `https://${ROOT_DOMAIN}`;

// Every restaurant signs in here (app.clutchkitchenbd.com). Which restaurant is not known until the
// account is, so the page is in Bangla; after sign-in the app follows the restaurant's own language.
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  if (await getSession()) redirect("/dashboard");
  const { callbackUrl } = await searchParams;
  // Only allow same-origin relative redirects.
  const safeCallback = callbackUrl?.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/dashboard";
  const t = makeT("bn");

  return (
    <I18nProvider lang="bn">
      <div lang="bn" className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
        <div className="relative hidden overflow-hidden bg-ink p-12 text-on-ink lg:flex lg:flex-col lg:justify-between">
          <div className="absolute -right-24 -top-24 size-[420px] rounded-full bg-ember-500/25 blur-3xl" />
          <div className="absolute -bottom-32 left-10 size-[360px] rounded-full bg-chart-1/15 blur-3xl" />
          <p className="relative text-sm font-medium text-on-ink/70">Clutch Kitchen</p>
          <div className="relative max-w-md">
            <h2 className="text-[40px] font-semibold leading-[1.15] tracking-[-0.02em]">রান্না আপনার, হিসাব আমাদের।</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-on-ink/65">
              {t("Ring up orders, fire tickets to the kitchen, track every gram of stock and see real profit by the end of service.")}
            </p>
          </div>
          <div className="relative grid grid-cols-3 gap-4 text-[13px] text-on-ink/60">
            <p>
              <span className="block text-lg text-on-ink">{t("POS")}</span>
              {t("split bills, tips, discounts")}
            </p>
            <p>
              <span className="block text-lg text-on-ink">{t("Stock")}</span>
              {t("recipes, deliveries, waste")}
            </p>
            <p>
              <span className="block text-lg text-on-ink">{t("P&L")}</span>
              {t("net of tax, COGS, expenses")}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-center px-5 py-12">
          <LoginForm callbackUrl={safeCallback} showDemo={process.env.NODE_ENV !== "production"} websiteUrl={WEBSITE_URL} />
        </div>
      </div>
    </I18nProvider>
  );
}
