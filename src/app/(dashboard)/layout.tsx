import { Sidebar } from "@/components/sidebar";
import { AppProvider } from "@/components/app-context";
import { AccountBanner } from "@/components/account-banner";
import { requireSession } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { currentBranch, getUserBranches, NoBranchError } from "@/lib/branch";
import { requireTenant } from "@/lib/tenant";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // First, so a session whose restaurant is gone (cancelled) goes to sign-in rather than an error page.
  const session = await requireSession();
  const [settings, tenant, branches] = await Promise.all([
    getSettings(),
    requireTenant(),
    getUserBranches(),
  ]);
  const branch = await currentBranch().catch((e) => {
    if (e instanceof NoBranchError) return null;
    throw e;
  });

  return (
    <AppProvider
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        role: session.user.role,
      }}
      org={{ slug: tenant.slug, plan: tenant.plan, status: tenant.status }}
      branches={branches}
      branch={branch}
      settings={{
        restaurantName: settings.restaurantName,
        currency: settings.currency,
        locale: settings.locale,
        timezone: settings.timezone,
        taxRate: settings.taxRate,
      }}
    >
      <div className="lg:flex">
        <Sidebar />
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          <div className="mx-auto max-w-350">
            <AccountBanner noBranch={!branch} />
            {children}
          </div>
        </main>
      </div>
    </AppProvider>
  );
}
