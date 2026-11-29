import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  if (await getSession()) redirect("/dashboard");
  const [{ callbackUrl }, settings] = await Promise.all([searchParams, getSettings()]);
  // Only allow same-origin relative redirects.
  const safeCallback = callbackUrl?.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/dashboard";

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 size-[420px] rounded-full bg-ember-500/25 blur-3xl" />
        <div className="absolute -bottom-32 left-10 size-[360px] rounded-full bg-chart-1/15 blur-3xl" />
        <p className="relative text-sm font-medium text-white/70">{settings.restaurantName}</p>
        <div className="relative max-w-md">
          <h2 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.03em]">
            Run the pass, not the paperwork.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-white/65">
            Ring up orders, fire tickets to the kitchen, track every gram of stock and see real
            profit by the end of service.
          </p>
        </div>
        <div className="relative grid grid-cols-3 gap-4 text-[13px] text-white/60">
          <p>
            <span className="num block text-lg text-white">POS</span>split bills, tips, discounts
          </p>
          <p>
            <span className="num block text-lg text-white">Stock</span>recipes, deliveries, waste
          </p>
          <p>
            <span className="num block text-lg text-white">P&amp;L</span>net of tax, COGS, expenses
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
