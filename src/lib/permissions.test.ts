import { describe, expect, it } from "vitest";
import { assignableRoles, can, canManageUser } from "./permissions";

describe("permissions", () => {
  it("keeps owner-only areas away from managers", () => {
    expect(can("OWNER", "settings")).toBe(true);
    expect(can("MANAGER", "settings")).toBe(false);
    expect(can("MANAGER", "audit")).toBe(false);
  });

  it("does not let cashiers void orders or see full reports", () => {
    expect(can("CASHIER", "orders:void")).toBe(false);
    expect(can("CASHIER", "reports:full")).toBe(false);
    expect(can("CASHIER", "pos")).toBe(true);
  });

  it("prevents managers from creating or managing owners and managers", () => {
    expect(assignableRoles("MANAGER")).toEqual(["CASHIER"]);
    expect(canManageUser("MANAGER", "OWNER")).toBe(false);
    expect(canManageUser("MANAGER", "MANAGER")).toBe(false);
    expect(canManageUser("MANAGER", "CASHIER")).toBe(true);
    expect(canManageUser("OWNER", "OWNER")).toBe(true);
    expect(canManageUser("CASHIER", "CASHIER")).toBe(false);
  });

  it("treats a missing role as no access", () => {
    expect(can(undefined, "pos")).toBe(false);
  });
});
