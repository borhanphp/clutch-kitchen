"use client";

import Link from "next/link";
import { AlertTriangle, Lock } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useT } from "@/components/i18n-provider";

/** Billing and access warnings shown above every dashboard page. */
export function AccountBanner({ noBranch }: { noBranch: boolean }) {
  const { org, can } = useApp();
  const t = useT();
  const billingLink = can("billing") ? (
    <Link href="/billing" className="font-medium underline underline-offset-2">
      {t("View bill")}
    </Link>
  ) : null;

  if (org.status === "SUSPENDED" || org.status === "CANCELLED") {
    return (
      <p className="mb-4 flex items-center gap-2 rounded-xl bg-bad-bg px-3.5 py-2.5 text-[13px] text-bad">
        <Lock className="size-4 shrink-0" aria-hidden />
        <span>
          {t("This account is suspended. You can view reports and records, but nothing can be changed until it is reactivated.")}{" "}
          {billingLink}
        </span>
      </p>
    );
  }
  if (org.status === "PAST_DUE") {
    return (
      <p className="mb-4 flex items-center gap-2 rounded-xl bg-warn-bg px-3.5 py-2.5 text-[13px] text-warn">
        <AlertTriangle className="size-4 shrink-0" aria-hidden />
        <span>
          {t("A payment is overdue. Please pay soon to avoid the account being suspended.")} {billingLink}
        </span>
      </p>
    );
  }
  if (noBranch) {
    return (
      <p className="mb-4 flex items-center gap-2 rounded-xl bg-warn-bg px-3.5 py-2.5 text-[13px] text-warn">
        <AlertTriangle className="size-4 shrink-0" aria-hidden />
        {t("Your account has no branch to work in. Ask the owner to give you access to one.")}
      </p>
    );
  }
  return null;
}
