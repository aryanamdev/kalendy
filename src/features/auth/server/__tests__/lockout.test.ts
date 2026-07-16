import { describe, expect, it } from "vitest";
import { lockoutDurationMs } from "../lockout";

describe("lockoutDurationMs()", () => {
  it("does not lock before the 5th failure", () => {
    expect(lockoutDurationMs(0)).toBeNull();
    expect(lockoutDurationMs(4)).toBeNull();
  });

  it("locks for 1 minute on the 5th failure", () => {
    expect(lockoutDurationMs(5)).toBe(1 * 60 * 1000);
  });

  it("locks for 5 minutes on the 6th failure", () => {
    expect(lockoutDurationMs(6)).toBe(5 * 60 * 1000);
  });

  it("caps at 15 minutes from the 7th failure onward", () => {
    expect(lockoutDurationMs(7)).toBe(15 * 60 * 1000);
    expect(lockoutDurationMs(20)).toBe(15 * 60 * 1000);
  });
});
