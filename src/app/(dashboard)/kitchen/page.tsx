import { subHours } from "date-fns";
import { requireCapability } from "@/lib/session";
import { getKitchenTickets } from "@/lib/kitchen";
import { KitchenBoard } from "./kitchen-board";
import { titled } from "@/lib/i18n-server";

export const generateMetadata = titled("Kitchen display");

export default async function KitchenPage() {
  await requireCapability("kitchen");
  const tickets = await getKitchenTickets(subHours(new Date(), 24));
  return <KitchenBoard initial={tickets} />;
}
