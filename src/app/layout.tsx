import type { Metadata } from "next";
import { connection } from "next/server";
import { Geist, Geist_Mono, Noto_Sans_Bengali } from "next/font/google";
import { Providers } from "@/components/providers";
import { getSettings } from "@/lib/settings";
import { getSession } from "@/lib/session";
import { themeScript } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Geist has no Bengali glyphs; this fills them in for the Bangla UI.
const bengali = Noto_Sans_Bengali({ variable: "--font-bengali", subsets: ["bengali"] });

export const metadata: Metadata = {
  title: { default: "Clutch Kitchen", template: "%s · Clutch Kitchen" },
  description: "Point of sale, inventory, expenses and profit reporting for restaurants",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection(); // the language lives in the database, so nothing is prerendered at build time
  // Start the session lookup now so it runs alongside the settings query instead of after it.
  // Errors are handled by whoever awaits it (the dashboard layout); this only silences the preload.
  getSession().catch(() => {});
  // Public pages (storefront, sign-in) must load even when the database does not.
  const language = await getSettings().then((s) => s.language, () => "en" as const);
  return (
    <html
      lang={language}
      data-theme="light"
      className={`${geistSans.variable} ${geistMono.variable} ${bengali.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased">
        <Providers lang={language}>{children}</Providers>
      </body>
    </html>
  );
}
