import { describe, expect, it } from "vitest";
import { phoneKey } from "./customers";

describe("phoneKey", () => {
  it("matches local and international forms of the same number", () => {
    expect(phoneKey("01712-345678")).toBe(phoneKey("+880 1712 345678"));
    expect(phoneKey("01712345678")).toBe("1712345678");
  });
  it("keeps short numbers as they are", () => {
    expect(phoneKey("12-34-56")).toBe("123456");
  });
});
