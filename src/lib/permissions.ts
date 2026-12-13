import type { Role } from "@prisma/client";

export type Capability =
  | "pos"
  | "orders:view"
  | "orders:void"
  | "kitchen"
  | "tables:edit"
  | "menu:view"
  | "menu:edit"
  | "inventory:view"
  | "inventory:edit"
  | "inventory:usage"
  | "suppliers"
  | "expenses"
  | "reports:full"
  | "reports:today"
  | "staff"
  | "settings"
  | "audit"
  // Owner only: add and edit branches, see the bill, manage domains.
  | "branches"
  | "billing"
  | "domains";

const MANAGER_CAPS: Capability[] = [
  "pos",
  "orders:view",
  "orders:void",
  "kitchen",
  "tables:edit",
  "menu:view",
  "menu:edit",
  "inventory:view",
  "inventory:edit",
  "inventory:usage",
  "suppliers",
  "expenses",
  "reports:full",
  "reports:today",
  "staff",
];

const roleCapabilities: Record<Role, Capability[]> = {
  OWNER: [...MANAGER_CAPS, "settings", "audit", "branches", "billing", "domains"],
  MANAGER: MANAGER_CAPS,
  CASHIER: ["pos", "orders:view", "kitchen", "menu:view", "inventory:view", "inventory:usage", "reports:today"],
};

export const ROLES: Role[] = ["OWNER", "MANAGER", "CASHIER"];

export function can(role: Role | undefined | null, capability: Capability): boolean {
  if (!role) return false;
  return roleCapabilities[role]?.includes(capability) ?? false;
}

// Owners manage everyone; managers manage cashiers only.
export function assignableRoles(actor: Role): Role[] {
  if (actor === "OWNER") return ["OWNER", "MANAGER", "CASHIER"];
  if (actor === "MANAGER") return ["CASHIER"];
  return [];
}

export function canManageUser(actor: Role, target: Role): boolean {
  return assignableRoles(actor).includes(target);
}
