import { route } from "@/lib/api";
import { deleteSupplierPayment } from "@/lib/supplier-dues";

export const DELETE = route<{ id: string }>("suppliers", async ({ params, session }) => {
  await deleteSupplierPayment(params.id, session.user.id);
  return { ok: true };
});
