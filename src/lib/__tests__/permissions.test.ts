import { describe, expect, it } from "vitest";
import { can } from "../permissions";

describe("can()", () => {
  it("grants when every required permission is present", () => {
    const granted = new Set(["members:view", "members:invite"] as const);
    expect(can(granted, "members:view")).toBe(true);
    expect(can(granted, ["members:view", "members:invite"])).toBe(true);
  });

  it("denies when any required permission is missing", () => {
    const granted = new Set(["members:view"] as const);
    expect(can(granted, "members:invite")).toBe(false);
    expect(can(granted, ["members:view", "members:invite"])).toBe(false);
  });

  it("accepts a plain iterable, not just a Set", () => {
    expect(can(["billing:view"], "billing:view")).toBe(true);
  });

  it("an empty required list is vacuously granted", () => {
    expect(can(new Set(), [])).toBe(true);
  });
});
