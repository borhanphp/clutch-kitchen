import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { appOrigin, parseHost } from "@/lib/tenant";
import { storefrontState } from "@/lib/storefront";
import { Storefront } from "./_storefront/storefront";

// The marketing website is a separate project (../website). This app's home page is either a
// restaurant's online ordering page or the way into the software.

export async function generateMetadata(): Promise<Metadata> {
  const host = parseHost((await headers()).get("host"));
  if (host.kind !== "slug" && host.kind !== "custom") return {};
  const state = await storefrontState().catch(() => null);
  const name = state?.tenant?.name ?? "Clutch Kitchen";
  return { title: { absolute: name }, openGraph: { title: name, type: "website" } };
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  // A restaurant's own domain shows its online ordering page (Standard and Premium plans, when switched on).
  const rawHost = (await headers()).get("host");
  const host = parseHost(rawHost);
  if (host.kind === "slug" || host.kind === "custom") {
    const state = await storefrontState();
    if (state.open) return <Storefront settings={state.settings} branchParam={(await searchParams).branch} />;
    // No online ordering here: staff who followed an old link sign in on the app.
    redirect(`${appOrigin(rawHost)}/login`);
  }
  // The app (app.clutchkitchenbd.com, localhost): signed-out staff land on /login.
  redirect("/dashboard");
}
