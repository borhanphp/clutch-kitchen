"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme";

export function ThemeSwitch({ className, labelled }: { className?: string; labelled?: boolean }) {
  const { resolved, setTheme } = useTheme();
  const dark = resolved === "dark";
  const text = dark ? "আলো জ্বালান" : "আলো নেভান";
  return (
    <button type="button" className={className} onClick={() => setTheme(dark ? "light" : "dark")} aria-label={labelled ? undefined : text} title={text}>
      {dark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
      {labelled ? text : null}
    </button>
  );
}
