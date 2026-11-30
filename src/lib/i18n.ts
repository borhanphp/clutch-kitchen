import { bn } from "@/lib/i18n-bn";

export const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "bn", label: "বাংলা (Bangla)" },
] as const;
export type Lang = (typeof LANGUAGES)[number]["id"];

export const isLang = (v: unknown): v is Lang => LANGUAGES.some((l) => l.id === v);

export type TVars = Record<string, string | number>;
export type T = (text: string, vars?: TVars) => string;

/**
 * Translations are keyed by the English text, so English needs no dictionary and any
 * string without a translation falls back to English. `{name}` placeholders are filled from vars.
 */
export function makeT(lang: Lang): T {
  const dict: Record<string, string> | null = lang === "bn" ? bn : null;
  return (text, vars) => {
    const s = dict && Object.hasOwn(dict, text) ? dict[text] : text;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
  };
}
