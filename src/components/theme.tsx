"use client";

import { useCallback, useEffect, useState } from "react";
import { THEME_KEY, THEMES, type Theme } from "@/lib/theme";

const EVENT = "themechange";

function readTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return THEMES.includes(t as Theme) ? (t as Theme) : "light";
  } catch {
    return "light";
  }
}

function apply(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

// Theme is a per-device preference kept in localStorage; every useTheme() stays in sync.
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>("light");
  const [resolved, setResolved] = useState<"light" | "dark">("light");

  useEffect(() => {
    const sync = () => {
      setThemeState(readTheme());
      setResolved(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    };
    sync();
    const media = matchMedia("(prefers-color-scheme: dark)");
    const onSystem = () => {
      if (readTheme() === "system") apply("system");
      sync();
    };
    window.addEventListener(EVENT, sync);
    // Another tab changed the theme.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY) return;
      apply(readTheme());
      sync();
    };
    window.addEventListener("storage", onStorage);
    media.addEventListener("change", onSystem);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", onStorage);
      media.removeEventListener("change", onSystem);
    };
  }, []);

  const setTheme = useCallback((next: Theme) => {
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
    apply(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { theme, resolved, setTheme };
}
