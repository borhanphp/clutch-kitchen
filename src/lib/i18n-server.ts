import { cache } from "react";
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { makeT } from "@/lib/i18n";

// Translator for server components, in the restaurant's chosen language.
export const getT = cache(async () => {
  await connection(); // the language lives in the database: wait for a real request, never query during a build
  return makeT((await getSettings()).language);
});

// `export const generateMetadata = titled("Reports")` gives a page a translated tab title.
export const titled = (title: string) => async () => ({ title: (await getT())(title) });
