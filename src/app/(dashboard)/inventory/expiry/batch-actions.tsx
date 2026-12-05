"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { api } from "@/lib/client-api";

export function BatchActions({ batchId, label, value }: { batchId: string; label: string; value: string }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [confirm, setConfirm] = useState<"waste" | "used" | null>(null);

  async function run(action: "waste" | "used") {
    const res = await api(`/api/stock-batches/${batchId}/close`, { body: { action } });
    if (!res.ok) return toast.error(res.error);
    toast.success(action === "waste" ? t("Logged as waste") : t("Marked as used"));
    setConfirm(null);
    router.refresh();
  }

  return (
    <div className="flex justify-end gap-1">
      <Button size="sm" variant="secondary" icon={Trash2} onClick={() => setConfirm("waste")}>
        {t("Throw away")}
      </Button>
      <Button size="sm" variant="ghost" icon={Check} onClick={() => setConfirm("used")}>
        {t("Already used")}
      </Button>
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === "waste" ? t("Throw away {what}?", { what: label }) : t("Already used?")}
        description={
          confirm === "waste"
            ? t("Takes it out of stock and logs {value} of waste.", { value })
            : t("Stock stays as it is; this batch just stops being flagged. Use it when the stock was already used or counted.")
        }
        confirmLabel={confirm === "waste" ? t("Throw away") : t("Mark as used")}
        danger={confirm === "waste"}
        onConfirm={() => (confirm ? run(confirm) : undefined)}
      />
    </div>
  );
}
