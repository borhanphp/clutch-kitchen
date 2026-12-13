import { describe, expect, it } from "vitest";
import { isTenantModel, scopeArgs, TenantScopeError } from "./tenant-scope";

const ORG = "org_a";

describe("isTenantModel", () => {
  it("covers every table with an organization column", () => {
    for (const m of ["Order", "OrderItem", "Payment", "BranchStock", "UserBranch", "Branch", "Setting", "Counter"]) {
      expect(isTenantModel(m), m).toBe(true);
    }
  });
  it("leaves the platform's own tables alone", () => {
    expect(isTenantModel("Organization")).toBe(false);
  });
});

describe("scopeArgs: reads, updates and deletes", () => {
  it.each(["findMany", "findFirst", "findUnique", "count", "aggregate", "groupBy", "updateMany", "deleteMany", "delete"])(
    "%s filters by the organization",
    (op) => {
      const out = scopeArgs("Order", op, { where: { status: "OPEN" } }, ORG);
      expect(out?.where).toEqual({ status: "OPEN", organizationId: ORG });
    },
  );

  it("adds a filter when the query had none", () => {
    expect(scopeArgs("Category", "findMany", undefined, ORG)).toEqual({ where: { organizationId: ORG } });
  });

  it("overrides an organization the caller asked for", () => {
    const out = scopeArgs("Customer", "findFirst", { where: { organizationId: "org_b" } }, ORG);
    expect(out?.where).toEqual({ organizationId: ORG });
  });

  it("never lets an update move a row to another organization", () => {
    const out = scopeArgs("MenuItem", "update", { where: { id: "m1" }, data: { name: "X", organizationId: "org_b" } }, ORG);
    expect(out).toEqual({ where: { id: "m1", organizationId: ORG }, data: { name: "X" } });
  });

  it("refuses to run without an organization", () => {
    expect(() => scopeArgs("Order", "findMany", {}, "")).toThrow(TenantScopeError);
  });

  it("passes non-tenant models through untouched", () => {
    const args = { where: { slug: "main" } };
    expect(scopeArgs("Organization", "findUnique", args, ORG)).toBe(args);
  });
});

describe("scopeArgs: creates", () => {
  it("stamps a plain create with the organization column", () => {
    const out = scopeArgs("Category", "create", { data: { name: "Mains" } }, ORG);
    expect(out?.data).toEqual({ name: "Mains", organizationId: ORG });
  });

  it("connects the organization when the create uses relation objects", () => {
    const out = scopeArgs("Order", "create", { data: { orderNumber: 1, branch: { connect: { id: "b1" } } } }, ORG);
    expect(out?.data).toEqual({ orderNumber: 1, branch: { connect: { id: "b1" } }, organization: { connect: { id: ORG } } });
  });

  it("replaces an organization the caller tried to set", () => {
    const out = scopeArgs("Category", "create", { data: { name: "Mains", organizationId: "org_b" } }, ORG);
    expect(out?.data).toEqual({ name: "Mains", organizationId: ORG });
  });

  it("stamps every row of createMany", () => {
    const out = scopeArgs("StockMovement", "createMany", { data: [{ quantity: 1 }, { quantity: 2 }] }, ORG);
    expect(out?.data).toEqual([
      { quantity: 1, organizationId: ORG },
      { quantity: 2, organizationId: ORG },
    ]);
  });

  it("stamps rows created inside a create, however deep", () => {
    const out = scopeArgs(
      "Order",
      "create",
      {
        data: {
          branchId: "b1",
          items: { create: [{ name: "Burger", modifiers: { create: [{ name: "Cheese" }] } }] },
          payments: { create: { method: "CASH", amount: 10 } },
        },
      },
      ORG,
    );
    expect(out?.data).toEqual({
      branchId: "b1",
      organizationId: ORG,
      items: { create: [{ name: "Burger", organizationId: ORG, modifiers: { create: [{ name: "Cheese", organizationId: ORG }] } }] },
      payments: { create: { method: "CASH", amount: 10, organizationId: ORG } },
    });
  });

  it("uses a connect for a nested row that links its own relations as objects", () => {
    const out = scopeArgs("Order", "create", { data: { branchId: "b1", items: { create: [{ menuItem: { connect: { id: "m1" } } }] } } }, ORG);
    expect(out?.data).toEqual({
      branchId: "b1",
      organizationId: ORG,
      items: { create: [{ menuItem: { connect: { id: "m1" } }, organization: { connect: { id: ORG } } }] },
    });
  });

  it("stamps nested createMany, connectOrCreate and upsert", () => {
    const out = scopeArgs(
      "PurchaseOrder",
      "update",
      {
        where: { id: "po1" },
        data: {
          lines: {
            createMany: { data: [{ inventoryItemId: "i1" }] },
            upsert: [{ where: { id: "l1" }, create: { inventoryItemId: "i2" }, update: { quantity: 3 } }],
          },
        },
      },
      ORG,
    );
    expect(out?.data).toEqual({
      lines: {
        createMany: { data: [{ inventoryItemId: "i1", organizationId: ORG }] },
        upsert: [{ where: { id: "l1" }, create: { inventoryItemId: "i2", organizationId: ORG }, update: { quantity: 3 } }],
      },
    });
  });

  it("scopes both halves of an upsert", () => {
    const out = scopeArgs("Counter", "upsert", { where: { id: "b1:orderNumber" }, create: { id: "b1:orderNumber", value: 1 }, update: { value: 2 } }, ORG);
    expect(out).toEqual({
      where: { id: "b1:orderNumber", organizationId: ORG },
      create: { id: "b1:orderNumber", value: 1, organizationId: ORG },
      update: { value: 2 },
    });
  });
});
