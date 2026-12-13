import { describe, expect, it } from "vitest";
import { parseHost } from "./tenant";

describe("parseHost", () => {
  it("treats the platform domain and localhost as the marketing site", () => {
    for (const h of ["clutchkitchenbd.com", "www.clutchkitchenbd.com", "localhost:3000", "127.0.0.1:3000", "CLUTCHKITCHENBD.COM."]) {
      expect(parseHost(h), h).toEqual({ kind: "marketing" });
    }
  });
  it("finds the admin host", () => {
    expect(parseHost("admin.clutchkitchenbd.com")).toEqual({ kind: "admin" });
    expect(parseHost("admin.localhost:3000")).toEqual({ kind: "admin" });
  });
  it("finds the shared sign-in portal", () => {
    expect(parseHost("app.clutchkitchenbd.com")).toEqual({ kind: "portal" });
    expect(parseHost("app.localhost:3000")).toEqual({ kind: "portal" });
  });
  it("reads a restaurant's slug from its subdomain, in production and locally", () => {
    expect(parseHost("kacchi-ghor.clutchkitchenbd.com")).toEqual({ kind: "slug", slug: "kacchi-ghor" });
    expect(parseHost("Kacchi-Ghor.localhost:3000")).toEqual({ kind: "slug", slug: "kacchi-ghor" });
  });
  it("never gives a reserved name or a deeper subdomain to a restaurant", () => {
    expect(parseHost("api.clutchkitchenbd.com")).toEqual({ kind: "marketing" });
    expect(parseHost("a.b.clutchkitchenbd.com")).toEqual({ kind: "marketing" });
  });
  it("treats any other host as a custom domain", () => {
    expect(parseHost("pos.kacchighor.com")).toEqual({ kind: "custom", hostname: "pos.kacchighor.com" });
    expect(parseHost("kacchighor.com:443")).toEqual({ kind: "custom", hostname: "kacchighor.com" });
  });
  it("does not mistake a look-alike domain for ours", () => {
    expect(parseHost("evilclutchkitchenbd.com")).toEqual({ kind: "custom", hostname: "evilclutchkitchenbd.com" });
  });
});
