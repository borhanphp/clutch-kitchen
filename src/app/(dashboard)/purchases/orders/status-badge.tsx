import type { PurchaseOrderStatus } from "@prisma/client";
import { Badge, type Tone } from "@/components/ui";
import { getT } from "@/lib/i18n-server";

const LOOK: Record<PurchaseOrderStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  SENT: { label: "Sent", tone: "info" },
  RECEIVED: { label: "Received", tone: "good" },
  CANCELLED: { label: "Cancelled", tone: "bad" },
};

export async function PoStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  const t = await getT();
  return <Badge tone={LOOK[status].tone}>{t(LOOK[status].label)}</Badge>;
}
