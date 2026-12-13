import { describe, expect, it } from "vitest";
import { pickAccount, type LoginAccount } from "./login-pick";

const account = (orgId: string): LoginAccount => ({
  userId: `u-${orgId}`,
  orgId,
  orgName: `Restaurant ${orgId}`,
  orgSlug: orgId,
  name: "Rahim",
  email: null,
  role: "CASHIER",
});

describe("pickAccount", () => {
  it("signs straight in when the login and password match one restaurant", () => {
    expect(pickAccount([account("a")])).toEqual({ kind: "account", account: account("a") });
  });
  it("asks which restaurant when they match several", () => {
    expect(pickAccount([account("a"), account("b")])).toEqual({ kind: "choose" });
  });
  it("uses the restaurant the person picked", () => {
    expect(pickAccount([account("a"), account("b")], "b")).toEqual({ kind: "account", account: account("b") });
  });
  it("never signs in to a restaurant whose password did not match", () => {
    expect(pickAccount([account("a")], "b")).toEqual({ kind: "none" });
    expect(pickAccount([], "a")).toEqual({ kind: "none" });
  });
  it("refuses when nothing matched", () => {
    expect(pickAccount([])).toEqual({ kind: "none" });
  });
});
