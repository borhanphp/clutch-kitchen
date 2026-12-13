import { describe, expect, it } from "vitest";
import { checkDns, CNAME_TARGET, hostnameSchema, publicOrigin } from "./domains";

const none = () => Promise.reject(new Error("ENODATA"));
const resolver = (r: Partial<{ cname: string[]; a: string[]; txt: string[][] }>) => ({
  resolveCname: () => (r.cname ? Promise.resolve(r.cname) : none()),
  resolve4: () => (r.a ? Promise.resolve(r.a) : none()),
  resolve6: none,
  resolveTxt: () => (r.txt ? Promise.resolve(r.txt) : none()),
});

describe("hostnameSchema", () => {
  it("cleans up what owners paste", () => {
    expect(hostnameSchema.parse(" https://POS.KacchiGhor.com/menu ")).toBe("pos.kacchighor.com");
    expect(hostnameSchema.parse("kacchighor.com.")).toBe("kacchighor.com");
  });
  it("rejects our own domain, IPs and junk", () => {
    for (const bad of ["clutchkitchenbd.com", "x.clutchkitchenbd.com", "1.2.3.4", "localhost", "nodot", "-bad.com", "a..b.com"]) {
      expect(hostnameSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("checkDns", () => {
  it("accepts a CNAME to the platform target or the restaurant's subdomain", async () => {
    expect(await checkDns("pos.k.com", "tok", "k", resolver({ cname: [`${CNAME_TARGET}.`] }))).toEqual({ ok: true, via: "CNAME" });
    expect(await checkDns("pos.k.com", "tok", "k", resolver({ cname: ["k.clutchkitchenbd.com"] }))).toEqual({ ok: true, via: "CNAME" });
  });
  it("accepts the TXT token", async () => {
    expect(await checkDns("k.com", "tok", "k", resolver({ a: ["9.9.9.9"], txt: [["to", "k"]] }))).toEqual({ ok: true, via: "TXT" });
  });
  it("explains what is wrong", async () => {
    const r = await checkDns("pos.k.com", "tok", "k", resolver({ cname: ["other.host.com"] }));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("other.host.com");
    const empty = await checkDns("pos.k.com", "tok", "k", resolver({}));
    expect(!empty.ok && empty.error).toContain("No DNS records");
  });
  it("does not trust another restaurant's subdomain", async () => {
    expect((await checkDns("pos.k.com", "tok", "k", resolver({ cname: ["someone-else.clutchkitchenbd.com"] }))).ok).toBe(false);
  });
});

describe("publicOrigin", () => {
  it("prefers a verified primary domain", () => {
    expect(publicOrigin("k", [])).toBe("https://k.clutchkitchenbd.com");
    expect(publicOrigin("k", [{ hostname: "k.com", isPrimary: true, verifiedAt: null }])).toBe("https://k.clutchkitchenbd.com");
    expect(publicOrigin("k", [{ hostname: "k.com", isPrimary: true, verifiedAt: new Date() }])).toBe("https://k.com");
  });
});
