"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button, Field, TextArea } from "@/components/ui";
import { useToast } from "@/components/toast";
import { api } from "@/lib/client-api";
import { useT } from "@/components/i18n-provider";

export function VoidOrderButton({
  orderId,
  orderNumber,
  hasStock,
}: {
  orderId: string;
  orderNumber: number;
  hasStock: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(true);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    const res = await api(`/api/orders/${orderId}/void`, { body: { reason, restock } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Order #{n} voided", { n: orderNumber }));
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="danger" icon={Ban} onClick={() => setOpen(true)}>
        {t("Void / refund")}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t("Void order #{n}", { n: orderNumber })}
        description={t("The order is kept for records but removed from sales totals.")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t("Cancel")}
            </Button>
            <Button variant="danger" disabled={busy || reason.trim().length < 3} onClick={submit}>
              {busy ? t("Voiding…") : t("Void order")}
            </Button>
          </>
        }
      >
        <Field label={t("Reason")} hint={t("Required. Shown in the audit log.")}>
          <TextArea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("e.g. Customer refund — cold food")}
            maxLength={300}
          />
        </Field>
        {hasStock ? (
          <label className="mt-4 flex items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={restock}
              onChange={(e) => setRestock(e.target.checked)}
              className="mt-0.5 size-4 accent-ink"
            />
            <span>
              {t("Return ingredients to stock")}
              <span className="block text-[12.5px] text-muted">
                {t("Untick if the food was already made and thrown away.")}
              </span>
            </span>
          </label>
        ) : null}
      </Modal>
    </>
  );
}
