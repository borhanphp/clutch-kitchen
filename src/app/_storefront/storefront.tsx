import { getT } from "@/lib/i18n-server";
import { onlineBranches, storefrontMenu } from "@/lib/storefront";
import type { AppSettings } from "@/lib/settings";
import { StorefrontClient } from "./storefront-client";

/** The restaurant's public ordering page, served at "/" on its own domain. */
export async function Storefront({ settings, branchParam }: { settings: AppSettings; branchParam?: string }) {
  const t = await getT();
  const branches = await onlineBranches();
  const branch = branches.find((b) => b.id === branchParam) ?? branches[0];
  if (!branch) {
    return (
      <main className="grid min-h-screen place-items-center px-4 text-center">
        <div>
          <h1 className="text-2xl font-semibold">{settings.restaurantName}</h1>
          <p className="mt-2 text-muted">{t("Online ordering is closed right now. Please call us.")}</p>
        </div>
      </main>
    );
  }
  const menu = await storefrontMenu(branch.id, settings);
  return (
    <StorefrontClient
      restaurant={{ name: settings.restaurantName, phone: branch.phone ?? settings.phone, notice: settings.storefront.notice }}
      locale={{ currency: settings.currency, locale: settings.locale, timezone: settings.timezone }}
      taxRate={settings.taxRate}
      options={{
        pickup: settings.storefront.pickup,
        delivery: settings.storefront.delivery,
        deliveryFee: settings.storefront.deliveryFee,
        minOrder: settings.storefront.minOrder,
      }}
      branches={branches.map((b) => ({ id: b.id, name: b.name, address: b.address }))}
      branchId={branch.id}
      menu={menu}
    />
  );
}
