import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(toCsv([["a,b", 'say "hi"', "line\nbreak"]])).toBe('"a,b","say ""hi""","line\nbreak"');
  });

  it("neutralizes spreadsheet formulas in text but not negative numbers", () => {
    expect(toCsv([["=SUM(A1)", "+1", -5]])).toBe("'=SUM(A1),'+1,-5");
  });

  it("renders empty cells for null and undefined", () => {
    expect(toCsv([[null, undefined, 0]])).toBe(",,0");
  });
});
