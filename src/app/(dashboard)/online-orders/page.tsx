import { redirect } from "next/navigation";
import { requireCapability } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { currentBranchId } from "@/lib/branch";
import { requireTenant } from "@/lib/tenant";
import { planAllows } from "@/lib/plans";
import { getSettings } from "@/lib/settings";
import { titled } from "@/lib/i18n-server";
import { OnlineOrdersClient } from "./online-orders-client";

export const generateMetadata = titled("Online orders");
export const dynamic = "force-dynamic";

export default async function OnlineOrdersPage() {
  await requireCapability("pos");
  const tenant = await requireTenant();
  if (!planAllows(tenant.plan, "storefront")) redirect("/dashboard");
  const [branchId, settings] = await Promise.all([currentBranchId(), getSettings()]);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const orders = await prisma.order.findMany({
    where: { branchId, source: "STOREFRONT", OR: [{ status: "OPEN" }, { createdAt: { gte: since } }] },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      orderNumber: true,
      status: true,
      kitchenStatus: true,
      orderType: true,
      contactName: true,
      contactPhone: true,
      deliveryAddress: true,
      note: true,
      total: true,
      deliveryFee: true,
      acceptedAt: true,
      voidReason: true,
      createdAt: true,
      items: { where: { voidedAt: null }, select: { name: true, quantity: true, modifiers: { select: { name: true, kind: true } } } },
    },
  });
  return (
    <OnlineOrdersClient
      enabled={settings.storefront.enabled}
      orders={orders.map((o) => ({
        ...o,
        total: Number(o.total),
        deliveryFee: Number(o.deliveryFee),
        acceptedAt: o.acceptedAt?.toISOString() ?? null,
        createdAt: o.createdAt.toISOString(),
      }))}
    />
  );
}
