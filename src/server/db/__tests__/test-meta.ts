/**
 * Auth rate limiters (src/lib/rate-limit.ts) are process-global singletons keyed by IP — real
 * behavior in production, but it means integration tests that call `registerUser`/`loginUser`
 * more than a handful of times in one file would trip each other's limits unless each call
 * looks like it came from a different caller. `freshMeta()` gives every call/test its own fake
 * IP so tests can call these functions as many times as the scenario needs without interference,
 * while a single test that wants to test *the rate limiter itself* just reuses one `freshMeta()`
 * result across its own calls.
 */
export function freshMeta(userAgent = "vitest"): { ipAddress: string; userAgent: string } {
  const octet = () => Math.floor(Math.random() * 255);
  return { ipAddress: `10.${octet()}.${octet()}.${octet()}`, userAgent };
}
