import { describe, expect, it } from "vitest";
import { computeAvailableSlots } from "../availability";

describe("computeAvailableSlots", () => {
  it("returns no slots when the location is closed", () => {
    const slots = computeAvailableSlots({
      durationMinutes: 30,
      locationOpen: null,
      staffWorking: { start: "09:00", end: "17:00" },
      bookedRanges: [],
    });
    expect(slots).toEqual([]);
  });

  it("returns no slots when the staff isn't working that day", () => {
    const slots = computeAvailableSlots({
      durationMinutes: 30,
      locationOpen: { start: "09:00", end: "17:00" },
      staffWorking: null,
      bookedRanges: [],
    });
    expect(slots).toEqual([]);
  });

  it("intersects location hours and staff hours", () => {
    const slots = computeAvailableSlots({
      durationMinutes: 60,
      stepMinutes: 60,
      locationOpen: { start: "09:00", end: "17:00" },
      staffWorking: { start: "12:00", end: "15:00" },
      bookedRanges: [],
    });
    expect(slots[0]!.start).toBe("12:00");
    expect(slots[slots.length - 1]!.end).toBe("15:00");
  });

  it("excludes a slot that overlaps an existing booking", () => {
    const slots = computeAvailableSlots({
      durationMinutes: 30,
      stepMinutes: 30,
      locationOpen: { start: "09:00", end: "12:00" },
      staffWorking: { start: "09:00", end: "12:00" },
      bookedRanges: [{ start: "10:00", end: "10:30" }],
    });
    expect(slots.map((s) => s.start)).not.toContain("10:00");
    expect(slots.map((s) => s.start)).toContain("09:30");
    expect(slots.map((s) => s.start)).toContain("10:30");
  });

  it("excludes a slot inside the staff's break", () => {
    const slots = computeAvailableSlots({
      durationMinutes: 30,
      stepMinutes: 30,
      locationOpen: { start: "09:00", end: "13:00" },
      staffWorking: { start: "09:00", end: "13:00" },
      staffBreak: { start: "12:00", end: "12:30" },
      bookedRanges: [],
    });
    expect(slots.map((s) => s.start)).not.toContain("12:00");
  });

  it("respects buffer-before/after around an existing booking", () => {
    const slots = computeAvailableSlots({
      durationMinutes: 30,
      stepMinutes: 15,
      bufferBeforeMinutes: 15,
      bufferAfterMinutes: 15,
      locationOpen: { start: "09:00", end: "12:00" },
      staffWorking: { start: "09:00", end: "12:00" },
      bookedRanges: [{ start: "10:00", end: "10:30" }],
    });
    // A candidate starting at 09:45 would occupy [09:30, 10:30] with buffers — conflicts with the 10:00 booking.
    expect(slots.map((s) => s.start)).not.toContain("09:45");
    // A candidate starting at 10:45 would occupy [10:30, 11:30] with buffers — right after the buffer clears.
    expect(slots.map((s) => s.start)).toContain("10:45");
  });

  it("never proposes a slot that runs past the working window", () => {
    const slots = computeAvailableSlots({
      durationMinutes: 45,
      stepMinutes: 15,
      locationOpen: { start: "09:00", end: "10:00" },
      staffWorking: { start: "09:00", end: "10:00" },
      bookedRanges: [],
    });
    expect(slots.every((s) => s.end <= "10:00")).toBe(true);
    expect(slots.map((s) => s.start)).toContain("09:00");
    expect(slots.map((s) => s.start)).not.toContain("09:30");
  });
});
