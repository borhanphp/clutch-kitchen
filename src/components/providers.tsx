"use client";

import { SessionProvider } from "next-auth/react";
import { ToastProvider } from "@/components/toast";
import { I18nProvider } from "@/components/i18n-provider";
import { RefreshProvider } from "@/components/refresh-provider";
import type { Lang } from "@/lib/i18n";

export function Providers({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return (
    <SessionProvider refetchOnWindowFocus={false}>
      <I18nProvider lang={lang}>
        <ToastProvider>
          <RefreshProvider>{children}</RefreshProvider>
        </ToastProvider>
      </I18nProvider>
    </SessionProvider>
  );
}
