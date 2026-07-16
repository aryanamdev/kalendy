import { describe, expect, it, vi, afterEach } from "vitest";
import { InMemoryRateLimiter } from "../rate-limit";

describe("InMemoryRateLimiter", () => {
  afterEach(() => vi.useRealTimers());

  it("allows up to the limit within the window", () => {
    const limiter = new InMemoryRateLimiter(3, 60_000);
    expect(limiter.consume("key")).toBe(true);
    expect(limiter.consume("key")).toBe(true);
    expect(limiter.consume("key")).toBe(true);
  });

  it("blocks once the limit is exceeded within the window", () => {
    const limiter = new InMemoryRateLimiter(2, 60_000);
    limiter.consume("key");
    limiter.consume("key");
    expect(limiter.consume("key")).toBe(false);
  });

  it("tracks separate keys independently", () => {
    const limiter = new InMemoryRateLimiter(1, 60_000);
    expect(limiter.consume("a")).toBe(true);
    expect(limiter.consume("b")).toBe(true);
    expect(limiter.consume("a")).toBe(false);
  });

  it("resets after the window elapses", () => {
    vi.useFakeTimers();
    const limiter = new InMemoryRateLimiter(1, 1000);
    expect(limiter.consume("key")).toBe(true);
    expect(limiter.consume("key")).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(limiter.consume("key")).toBe(true);
  });
});
