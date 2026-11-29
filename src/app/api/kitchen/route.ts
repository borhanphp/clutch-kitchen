import { subHours } from "date-fns";
import { route } from "@/lib/api";
import { getKitchenTickets } from "@/lib/kitchen";

export const dynamic = "force-dynamic";

export const GET = route("kitchen", async () => getKitchenTickets(subHours(new Date(), 24)));
