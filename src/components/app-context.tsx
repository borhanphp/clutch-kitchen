"use client";

import { createContext, useContext, useMemo } from "react";
import type { OrgStatus, Plan, Role } from "@prisma/client";
import { makeFormatter, type Formatter } from "@/lib/format";
import { can, type Capability } from "@/lib/permissions";
import { planAllows, type Feature } from "@/lib/plans";

export type ClientSettings = {
  restaurantName: string;
  currency: string;
  locale: string;
  timezone: string;
  taxRate: number;
};

export type ClientUser = { id: string; name: string; email: string | null; role: Role };

export type ClientBranch = { id: string; name: string; code: string };

export type ClientOrg = { slug: string; plan: Plan; status: OrgStatus };

type Ctx = {
  settings: ClientSettings;
  user: ClientUser;
  org: ClientOrg;
  // Branches this user may work in, and the one this browser is working in.
  branches: ClientBranch[];
  branch: ClientBranch | null;
  fmt: Formatter;
  can: (c: Capability) => boolean;
  has: (f: Feature) => boolean;
};

const AppContext = createContext<Ctx | null>(null);

export function AppProvider({
  settings,
  user,
  org,
  branches,
  branch,
  children,
}: {
  settings: ClientSettings;
  user: ClientUser;
  org: ClientOrg;
  branches: ClientBranch[];
  branch: ClientBranch | null;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({
      settings,
      user,
      org,
      branches,
      branch,
      fmt: makeFormatter(settings),
      can: (c: Capability) => can(user.role, c),
      has: (f: Feature) => planAllows(org.plan, f),
    }),
    [settings, user, org, branches, branch],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
