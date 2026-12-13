import { cache } from "react";
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { getTenant } from "@/lib/tenant";
import { makeT } from "@/lib/i18n";

// Translator for server components, in the restaurant's chosen language.
// Hosts with no restaurant (marketing site, admin) have no settings: they get English.
export const getT = cache(async () => {
  await connection(); // the language lives in the database: wait for a real request, never query during a build
  if (!(await getTenant())) return makeT("en");
  return makeT((await getSettings()).language);
});

// `export const generateMetadata = titled("Reports")` gives a page a translated tab title.
export const titled = (title: string) => async () => ({ title: (await getT())(title) });
