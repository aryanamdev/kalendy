/**
 * Exponential-backoff account lockout — ARCHITECTURE.md §3, phase-1-foundation.md §4.1: 5th
 * failure locks for 1 minute, 6th for 5 minutes, 7th+ caps at 15 minutes. Pure function so it's
 * unit-testable without touching the database.
 */
export function lockoutDurationMs(failedLoginCount: number): number | null {
  if (failedLoginCount < 5) return null;
  if (failedLoginCount === 5) return 1 * 60 * 1000;
  if (failedLoginCount === 6) return 5 * 60 * 1000;
  return 15 * 60 * 1000;
}
