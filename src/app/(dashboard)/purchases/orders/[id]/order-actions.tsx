"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Copy, Mail, MessageCircle, PackageCheck, Pencil, Printer, RotateCcw, Send } from "lucide-react";
import type { PurchaseOrderStatus } from "@prisma/client";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Button, ButtonLink, buttonClass } from "@/components/ui";
import { api } from "@/lib/client-api";
import { nextKey, orderBody, orderInvalid, OrderEditor, type DraftOrder, type PoStock, type PoSupplier } from "../order-editor";

type Saved = {
  supplierId: string;
  note: string;
  expectedAt: string;
  lines: { inventoryItemId: string; quantity: number; unitCost: number }[];
};

const toDraft = (o: Saved): DraftOrder => ({
  key: nextKey(),
  supplierId: o.supplierId,
  note: o.note,
  expectedAt: o.expectedAt,
  lines: o.lines.map((l) => ({ key: nextKey(), inventoryItemId: l.inventoryItemId, quantity: String(l.quantity), unitCost: String(l.unitCost), include: true })),
});

export function OrderActions({
  id,
  status,
  canEdit,
  message,
  subject,
  whatsapp,
  email,
  editing,
  stock,
  suppliers,
}: {
  id: string;
  status: PurchaseOrderStatus;
  canEdit: boolean;
  message: string;
  subject: string;
  whatsapp: string | null;
  email: string | null;
  editing: Saved;
  stock: PoStock[];
  suppliers: PoSupplier[];
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [draft, setDraft] = useState<DraftOrder | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = status === "DRAFT" || status === "SENT";

  async function act(action: "send" | "cancel" | "reopen") {
    setBusy(true);
    const res = await api(`/api/purchase-orders/${id}/status`, { body: { action } });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(action === "send" ? t("Marked as sent") : action === "cancel" ? t("Order cancelled") : t("Order reopened"));
    router.refresh();
  }

  async function save() {
    if (!draft || orderInvalid(draft)) return;
    setBusy(true);
    const res = await api(`/api/purchase-orders/${id}`, { method: "PATCH", body: orderBody(draft) });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Order updated"));
    setDraft(null);
    router.refresh();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success(t("Copied. Paste it into a message to the supplier."));
    } catch {
      toast.error(t("Could not copy. Select the text and copy it yourself."));
    }
  }

  return (
    <>
      {status !== "CANCELLED" ? (
        <>
          <Button variant="secondary" icon={Copy} onClick={copy}>
            {t("Copy for supplier")}
          </Button>
          {whatsapp ? (
            <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
              <MessageCircle className="size-4" aria-hidden />
              {t("WhatsApp")}
            </a>
          ) : null}
          {email ? (
            <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`} className={buttonClass("secondary")}>
              <Mail className="size-4" aria-hidden />
              {t("Email")}
            </a>
          ) : null}
        </>
      ) : null}
      <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
        {t("Print")}
      </Button>

      {canEdit && open ? (
        <>
          <Button variant="secondary" icon={Pencil} onClick={() => setDraft(toDraft(editing))}>
            {t("Edit")}
          </Button>
          <Button variant="ghost" icon={Ban} onClick={() => setCancelling(true)} disabled={busy}>
            {t("Cancel order")}
          </Button>
          {status === "DRAFT" ? (
            <Button variant="secondary" icon={Send} onClick={() => act("send")} disabled={busy}>
              {t("Mark as sent")}
            </Button>
          ) : null}
          <ButtonLink href={`/purchases/new?po=${id}`} variant="primary" icon={PackageCheck}>
            {t("Receive delivery")}
          </ButtonLink>
        </>
      ) : null}
      {canEdit && status === "CANCELLED" ? (
        <Button variant="secondary" icon={RotateCcw} onClick={() => act("reopen")} disabled={busy}>
          {t("Reopen")}
        </Button>
      ) : null}

      <ConfirmDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        onConfirm={async () => {
          await act("cancel");
          setCancelling(false);
        }}
        title={t("Cancel this order?")}
        description={t("Its items stop counting as on order. You can reopen it later.")}
        confirmLabel={t("Cancel order")}
        danger
      />

      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        title={t("Edit order")}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDraft(null)} disabled={busy}>
              {t("Cancel")}
            </Button>
            <Button onClick={save} disabled={busy || !draft || orderInvalid(draft)}>
              {t("Save changes")}
            </Button>
          </>
        }
      >
        {draft ? <OrderEditor order={draft} onChange={setDraft} stock={stock} suppliers={suppliers} /> : null}
      </Modal>
    </>
  );
}
