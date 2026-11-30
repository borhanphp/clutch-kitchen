import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { getT } from "@/lib/i18n-server";

export default async function NotFound() {
  const t = await getT();
  return (
    <div className="grid min-h-[70vh] place-items-center px-4 text-center">
      <div>
        <p className="num text-sm font-medium text-ember-600">404</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t("This page isn't on the menu")}</h1>
        <p className="mt-2 text-sm text-muted">{t("It may have been removed, or the link is wrong.")}</p>
        <Link href="/dashboard" className={buttonClass("primary", "md", "mt-6")}>
          {t("Back to dashboard")}
        </Link>
      </div>
    </div>
  );
}
