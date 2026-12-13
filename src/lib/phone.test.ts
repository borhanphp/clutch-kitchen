import { describe, expect, it } from "vitest";
import { phoneProblem } from "./phone";

describe("phone numbers", () => {
  it("accepts local and international forms", () => {
    expect(phoneProblem("01711-000000")).toBeNull();
    expect(phoneProblem("+880 1711 000000")).toBeNull();
    expect(phoneProblem("(02) 955 1234")).toBeNull();
  });

  it("rejects letters and numbers that are too short", () => {
    expect(phoneProblem("abcxyz")).toBe("Use digits only (spaces, +, - and brackets are fine).");
    expect(phoneProblem("0171abc0000")).not.toBeNull();
    expect(phoneProblem("12345")).toBe("This number is too short.");
  });
});
