"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/components/i18n-provider";

export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div>
        <div className="mx-auto grid size-11 place-items-center rounded-full bg-bad-bg text-bad">
          <AlertTriangle className="size-5" aria-hidden />
        </div>
        <h1 className="mt-3 text-xl font-semibold tracking-tight">{t("Something went wrong")}</h1>
        <p className="mt-1 text-sm text-muted">{t("The page couldn't load. Check your connection and try again.")}</p>
        <Button className="mt-5" onClick={reset}>
          {t("Try again")}
        </Button>
      </div>
    </div>
  );
}
