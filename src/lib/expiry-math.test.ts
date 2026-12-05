import { describe, expect, it } from "vitest";
import { addDays, batchesLeft, daysUntil, expiryStatus } from "./expiry-math";

const lots = [
  { id: "old", quantity: 5, receivedAt: "2026-12-01T09:00:00Z" },
  { id: "mid", quantity: 10, receivedAt: "2026-12-03T09:00:00Z" },
  { id: "new", quantity: 8, receivedAt: "2026-12-05T09:00:00Z" },
];

describe("stock expiry", () => {
  it("gives what is on hand to the newest lots first (oldest used first)", () => {
    const left = batchesLeft(12, lots);
    expect([left.get("new"), left.get("mid"), left.get("old")]).toEqual([8, 4, 0]);
  });

  it("leaves older lots empty and ignores negative stock", () => {
    expect(batchesLeft(3, lots).get("new")).toBe(3);
    expect(batchesLeft(-2, lots).get("new")).toBe(0);
    // More on hand than the lots: the extra is older stock with no lot.
    expect(batchesLeft(40, lots).get("old")).toBe(5);
  });

  it("counts days and flags expired and soon", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(daysUntil("2026-12-07", "2026-12-04")).toBe(3);
    expect(expiryStatus("2026-12-03", "2026-12-04", 3)).toBe("expired");
    expect(expiryStatus("2026-12-04", "2026-12-04", 3)).toBe("soon");
    expect(expiryStatus("2026-12-07", "2026-12-04", 3)).toBe("soon");
    expect(expiryStatus("2026-12-08", "2026-12-04", 3)).toBe("ok");
  });
});
