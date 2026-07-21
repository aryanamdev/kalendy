/**
 * Rate limiting — ARCHITECTURE.md §4. An in-memory sliding-window limiter, correct for a single
 * instance (local dev, and early production before horizontal scaling). Swapping to a
 * Redis-backed implementation for multi-instance deployments means implementing this same
 * interface — call sites (src/features/auth/server/service.ts) never change.
 */
export interface RateLimiter {
  /** Returns true if the action is allowed (and records the attempt); false if the limit is hit. */
  consume(key: string): boolean;
}

interface Bucket {
  count: number;
  windowStart: number;
}

export class InMemoryRateLimiter implements RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  consume(key: string): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(key);

    if (!bucket || now - bucket.windowStart >= this.windowMs) {
      this.buckets.set(key, { count: 1, windowStart: now });
      return true;
    }

    if (bucket.count >= this.limit) {
      return false;
    }

    bucket.count += 1;
    return true;
  }
}

// Named instances per docs/phase-1-foundation.md §3's stated limits.
export const loginRateLimiter = new InMemoryRateLimiter(10, 15 * 60 * 1000);
export const registerRateLimiter = new InMemoryRateLimiter(5, 60 * 60 * 1000);
export const resendVerificationRateLimiter = new InMemoryRateLimiter(3, 60 * 60 * 1000);
export const forgotPasswordRateLimiter = new InMemoryRateLimiter(5, 60 * 60 * 1000);
// Pre-launch audit (2026-07-18): members:invite had no throttle at all — a member holding that
// permission could loop-call it to spam an arbitrary inbox (the invite upsert resends on every
// call) or drive up email-provider cost. Keyed per-organization, not per-invitee, so it can't be
// sidestepped by rotating target emails; generous enough (20/hour) not to block a real onboarding
// batch.
export const inviteRateLimiter = new InMemoryRateLimiter(20, 60 * 60 * 1000);

// Public API (phase-16-platform.md §2) — keyed per API key, not per IP, so one integration's
// traffic can't starve another org's key sharing the same NAT/proxy.
export const publicApiRateLimiter = new InMemoryRateLimiter(100, 60 * 1000);
