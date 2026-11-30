"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/components/i18n-provider";

export function PrintButton() {
  const t = useT();
  return (
    <Button icon={Printer} onClick={() => window.print()}>
      {t("Print")}
    </Button>
  );
}
