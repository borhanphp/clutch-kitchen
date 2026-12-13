import { describe, expect, it } from "vitest";
import { hasLogin, loginColumns, loginFieldsSchema, parseLoginId } from "./login-id";

describe("parseLoginId", () => {
  it("reads an email", () => {
    expect(parseLoginId("  Owner@Restaurant.com ")).toEqual({ field: "email", value: "owner@restaurant.com" });
  });
  it("reads a mobile number in any common form", () => {
    for (const v of ["01711000001", "+8801711000001", "017-1100-0001", "880 1711 000001"]) {
      expect(parseLoginId(v), v).toEqual({ field: "phoneKey", value: "1711000001" });
    }
  });
  it("reads a username", () => {
    expect(parseLoginId("Cashier.1")).toEqual({ field: "username", value: "cashier.1" });
  });
  it("rejects empty input and numbers too short to be a phone", () => {
    expect(parseLoginId("   ")).toBeNull();
    expect(parseLoginId("123")).toBeNull();
  });
});

describe("loginFieldsSchema", () => {
  it("turns blanks into null and normalizes the rest", () => {
    const parsed = loginFieldsSchema.parse({ email: " A@B.com ", phone: "", username: "  Rahim_1 " });
    expect(parsed).toEqual({ email: "a@b.com", phone: null, username: "rahim_1" });
    expect(loginColumns(parsed)).toEqual({ email: "a@b.com", phone: null, phoneKey: null, username: "rahim_1" });
  });
  it("keeps the phone and stores its key", () => {
    const parsed = loginFieldsSchema.parse({ phone: "+880 1711-000001" });
    expect(loginColumns(parsed)).toMatchObject({ phone: "+880 1711-000001", phoneKey: "1711000001" });
  });
  it("refuses usernames that could be read as a phone or an email", () => {
    expect(loginFieldsSchema.safeParse({ username: "01711000001" }).success).toBe(false);
    expect(loginFieldsSchema.safeParse({ username: "a@b" }).success).toBe(false);
  });
  it("requires at least one way to sign in", () => {
    expect(hasLogin({ email: null, phone: null, username: null })).toBe(false);
    expect(hasLogin({ username: "rahim" })).toBe(true);
  });
});
