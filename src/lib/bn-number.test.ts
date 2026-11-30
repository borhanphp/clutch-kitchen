import { describe, expect, it } from "vitest";
import { bnNumber } from "./bn-number";

describe("bnNumber", () => {
  it("writes Bangla digits with South Asian grouping", () => {
    expect(bnNumber(8.75)).toBe("৮.৭৫");
    expect(bnNumber(1240)).toBe("১,২৪০");
    expect(bnNumber(1234567)).toBe("১২,৩৪,৫৬৭");
    expect(bnNumber(0)).toBe("০");
  });
});
