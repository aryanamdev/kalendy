import { describe, expect, it, beforeAll, vi } from "vitest";
import { issueMfaChallenge, verifyMfaChallenge } from "../mfa-challenge";

describe("MFA login challenge", () => {
  beforeAll(() => {
    process.env["AUTH_SECRET"] = "test-secret-for-mfa-challenge-signing";
  });

  it("round-trips a valid, unexpired token back to the user id", () => {
    const token = issueMfaChallenge("user-123");
    expect(verifyMfaChallenge(token)).toBe("user-123");
  });

  it("rejects a malformed token", () => {
    expect(verifyMfaChallenge("not-a-real-token")).toBeNull();
  });

  it("rejects a tampered signature", () => {
    const token = issueMfaChallenge("user-123");
    const parts = token.split(".");
    const tampered = [parts[0], parts[1], "forged-signature"].join(".");
    expect(verifyMfaChallenge(tampered)).toBeNull();
  });

  it("rejects a token whose payload was swapped to a different user", () => {
    const tokenA = issueMfaChallenge("user-a");
    const tokenB = issueMfaChallenge("user-b");
    const [, expiresAtA, sigA] = tokenA.split(".");
    const [userB] = tokenB.split(".");
    const frankensteined = [userB, expiresAtA, sigA].join(".");
    expect(verifyMfaChallenge(frankensteined)).toBeNull();
  });

  it("rejects an expired token", () => {
    vi.useFakeTimers();
    const token = issueMfaChallenge("user-123");
    vi.advanceTimersByTime(6 * 60 * 1000); // past the 5-minute TTL
    expect(verifyMfaChallenge(token)).toBeNull();
    vi.useRealTimers();
  });
});
