import { subHours } from "date-fns";
import { requireCapability } from "@/lib/session";
import { getKitchenTickets } from "@/lib/kitchen";
import { KitchenBoard } from "./kitchen-board";

export const metadata = { title: "Kitchen display" };

export default async function KitchenPage() {
  await requireCapability("kitchen");
  const tickets = await getKitchenTickets(subHours(new Date(), 24));
  return <KitchenBoard initial={tickets} />;
}
