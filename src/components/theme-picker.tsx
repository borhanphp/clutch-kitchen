"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { useTheme } from "@/components/theme";
import { cn } from "@/lib/format";
import type { Theme } from "@/lib/theme";

const OPTIONS: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
];

// Applies immediately and is remembered on this device only.
export function ThemePicker() {
  const t = useT();
  const { theme, setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label={t("Theme")} className="grid grid-cols-3 gap-2">
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={theme === o.id}
          onClick={() => setTheme(o.id)}
          className={cn(
            "flex flex-col items-center gap-1.5 rounded-lg border px-3 py-3 text-[13px] font-medium transition",
            theme === o.id ? "border-ink bg-sunken/60 text-ink" : "border-line text-ink-2 hover:border-line-strong",
          )}
        >
          <o.icon className="size-4" aria-hidden />
          {t(o.label)}
        </button>
      ))}
    </div>
  );
}
