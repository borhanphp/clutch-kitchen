import { describe, expect, it } from "vitest";
import { orderRef, parseOrderRef } from "./order-ref";

describe("order references", () => {
  it("names orders with the branch code only when given", () => {
    expect(orderRef(1091)).toBe("#1091");
    expect(orderRef(1091, "DHN")).toBe("DHN-1091");
  });
  it("parses what staff type into the search box", () => {
    expect(parseOrderRef("1091")).toEqual({ code: null, orderNumber: 1091 });
    expect(parseOrderRef("#1091")).toEqual({ code: null, orderNumber: 1091 });
    expect(parseOrderRef("dhn-1091")).toEqual({ code: "DHN", orderNumber: 1091 });
    expect(parseOrderRef("DHN 7")).toEqual({ code: "DHN", orderNumber: 7 });
    expect(parseOrderRef("biryani")).toBeNull();
    expect(parseOrderRef("0")).toBeNull();
    expect(parseOrderRef("")).toBeNull();
  });
});
