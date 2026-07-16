import { describe, expect, it } from "vitest";
import { checkPasswordStrength, PASSWORD_MIN_LENGTH } from "../password";

describe("checkPasswordStrength()", () => {
  it("rejects passwords shorter than the minimum length even if zxcvbn scores them well", () => {
    const result = checkPasswordStrength("Sh0rt!");
    expect(result.isAcceptable).toBe(false);
  });

  it("rejects common/weak passwords", () => {
    const result = checkPasswordStrength("password123");
    expect(result.isAcceptable).toBe(false);
  });

  it("accepts a long, high-entropy password", () => {
    const result = checkPasswordStrength("correct-horse-battery-staple-93!xz");
    expect(result.isAcceptable).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(2);
  });

  it("penalizes passwords built from user inputs (email/name)", () => {
    const weak = checkPasswordStrength("JaneSmithJaneSmith1", ["Jane Smith", "jane@example.com"]);
    const strong = checkPasswordStrength("q7#kP2!vLm9zR4xT", ["Jane Smith", "jane@example.com"]);
    expect(strong.score).toBeGreaterThanOrEqual(weak.score);
  });

  it(`enforces PASSWORD_MIN_LENGTH (${PASSWORD_MIN_LENGTH}) even for a high-entropy password`, () => {
    const shortButRandom = "qX9#zR2!Lp".slice(0, PASSWORD_MIN_LENGTH - 1);
    expect(shortButRandom).toHaveLength(PASSWORD_MIN_LENGTH - 1);
    expect(checkPasswordStrength(shortButRandom).isAcceptable).toBe(false);
  });
});
