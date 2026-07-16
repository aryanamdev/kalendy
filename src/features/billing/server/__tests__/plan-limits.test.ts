import { describe, expect, it } from "vitest";
import { planChangeBlockedReason } from "../plan-limits";

describe("planChangeBlockedReason()", () => {
  it("allows a plan change when the org is within the target plan's staff limit", () => {
    expect(planChangeBlockedReason(3, { maxStaff: 3, maxLocations: 1 })).toBeNull();
    expect(planChangeBlockedReason(1, { maxStaff: 15, maxLocations: 3 })).toBeNull();
  });

  it("blocks a downgrade when active members exceed the target plan's staff limit", () => {
    const reason = planChangeBlockedReason(5, { maxStaff: 3, maxLocations: 1 });
    expect(reason).not.toBeNull();
    expect(reason).toMatch(/3 staff/);
    expect(reason).toMatch(/Remove 2 members/);
  });

  it("uses singular phrasing for exactly one excess member", () => {
    const reason = planChangeBlockedReason(4, { maxStaff: 3, maxLocations: 1 });
    expect(reason).toMatch(/Remove 1 member\b/);
    expect(reason).not.toMatch(/1 members/);
  });
});
