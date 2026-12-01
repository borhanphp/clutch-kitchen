import { Sidebar } from "@/components/sidebar";
import { AppProvider } from "@/components/app-context";
import { requireSession } from "@/lib/session";
import { getSettings } from "@/lib/settings";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [session, settings] = await Promise.all([requireSession(), getSettings()]);

  return (
    <AppProvider
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        role: session.user.role,
      }}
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
          <div className="mx-auto max-w-350">{children}</div>
        </main>
      </div>
    </AppProvider>
  );
}
