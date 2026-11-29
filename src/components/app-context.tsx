"use client";

import { createContext, useContext, useMemo } from "react";
import type { Role } from "@prisma/client";
import { makeFormatter, type Formatter } from "@/lib/format";
import { can, type Capability } from "@/lib/permissions";

export type ClientSettings = {
  restaurantName: string;
  currency: string;
  locale: string;
  timezone: string;
  taxRate: number;
};

export type ClientUser = { id: string; name: string; email: string; role: Role };

type Ctx = {
  settings: ClientSettings;
  user: ClientUser;
  fmt: Formatter;
  can: (c: Capability) => boolean;
};

const AppContext = createContext<Ctx | null>(null);

export function AppProvider({
  settings,
  user,
  children,
}: {
  settings: ClientSettings;
  user: ClientUser;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({
      settings,
      user,
      fmt: makeFormatter(settings),
      can: (c: Capability) => can(user.role, c),
    }),
    [settings, user],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
