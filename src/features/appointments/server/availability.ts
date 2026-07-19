/**
 * Pure availability-slot computation — phase-6-booking-engine.md §2. No DB calls in here on
 * purpose: callers (service.ts) resolve working hours / leave / existing bookings from the
 * database first, then hand this function plain data, so the actual slot-finding logic is
 * unit-testable without a database.
 */

export interface TimeRange {
  start: string; // "HH:MM"
  end: string; // "HH:MM"
}

export interface AvailabilityInput {
  durationMinutes: number;
  stepMinutes?: number;
  bufferBeforeMinutes?: number;
  bufferAfterMinutes?: number;
  /** null = location closed this day. */
  locationOpen: TimeRange | null;
  /** null = staff not working this day (off, on leave, or no shift/working-hours entry). */
  staffWorking: TimeRange | null;
  staffBreak?: TimeRange | null;
  /** Existing booked ranges for this staff/room on this day (already excludes cancelled/no-show). */
  bookedRanges: TimeRange[];
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
}

function fromMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60)
    .toString()
    .padStart(2, "0");
  const m = (minutes % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

export function computeAvailableSlots(input: AvailabilityInput): TimeRange[] {
  if (!input.locationOpen || !input.staffWorking) return [];

  const stepMinutes = input.stepMinutes ?? 15;
  const bufferBefore = input.bufferBeforeMinutes ?? 0;
  const bufferAfter = input.bufferAfterMinutes ?? 0;

  const windowStart = Math.max(
    toMinutes(input.locationOpen.start),
    toMinutes(input.staffWorking.start),
  );
  const windowEnd = Math.min(toMinutes(input.locationOpen.end), toMinutes(input.staffWorking.end));
  if (windowStart >= windowEnd) return [];

  const occupied: Array<[number, number]> = input.bookedRanges.map((r): [number, number] => [
    toMinutes(r.start),
    toMinutes(r.end),
  ]);
  if (input.staffBreak) {
    occupied.push([toMinutes(input.staffBreak.start), toMinutes(input.staffBreak.end)]);
  }

  const slots: TimeRange[] = [];
  for (let t = windowStart; t + input.durationMinutes <= windowEnd; t += stepMinutes) {
    const candidateStart = t - bufferBefore;
    const candidateEnd = t + input.durationMinutes + bufferAfter;
    const conflicts = occupied.some(([s, e]) => candidateStart < e && s < candidateEnd);
    if (!conflicts) {
      slots.push({ start: fromMinutes(t), end: fromMinutes(t + input.durationMinutes) });
    }
  }
  return slots;
}
