import { describe, expect, it, beforeAll } from "vitest";
import {
  generateToken,
  hashToken,
  encryptSecret,
  decryptSecret,
  encryptPii,
  decryptPii,
  rolloutBucket,
} from "../crypto";

describe("token generation/hashing", () => {
  it("generates unique, URL-safe tokens", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("hashToken is deterministic and one-way-looking", () => {
    const token = "fixed-value";
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toBe(token);
  });
});

describe("MFA secret encryption", () => {
  beforeAll(() => {
    process.env["MFA_ENCRYPTION_KEY"] = Buffer.alloc(32, 7).toString("base64");
  });

  it("round-trips plaintext through encrypt/decrypt", () => {
    const plaintext = "JBSWY3DPEHPK3PXP";
    const packed = encryptSecret(plaintext);
    expect(packed).not.toContain(plaintext);
    expect(decryptSecret(packed)).toBe(plaintext);
  });

  it("produces a different ciphertext each time (random IV)", () => {
    const a = encryptSecret("same-secret");
    const b = encryptSecret("same-secret");
    expect(a).not.toBe(b);
  });

  it("rejects a tampered payload", () => {
    const packed = encryptSecret("tamper-me");
    const [iv, tag, ct] = packed.split(":");
    const tampered = [iv, tag, Buffer.from("x".repeat(ct!.length)).toString("base64")].join(":");
    expect(() => decryptSecret(tampered)).toThrow();
  });
});

describe("PII encryption", () => {
  beforeAll(() => {
    process.env["PII_ENCRYPTION_KEY"] = Buffer.alloc(32, 3).toString("base64");
  });

  it("round-trips plaintext through encrypt/decrypt", () => {
    const plaintext = "Penicillin allergy — anaphylaxis risk.";
    const packed = encryptPii(plaintext);
    expect(packed).not.toContain(plaintext);
    expect(decryptPii(packed)).toBe(plaintext);
  });

  it("uses a separate key from MFA encryption (cross-decryption fails)", () => {
    process.env["MFA_ENCRYPTION_KEY"] = Buffer.alloc(32, 7).toString("base64");
    const packed = encryptPii("some medical note");
    expect(() => decryptSecret(packed)).toThrow();
  });
});

describe("rolloutBucket()", () => {
  it("is deterministic for the same org+feature", () => {
    const a = rolloutBucket("org-1", "custom_roles");
    const b = rolloutBucket("org-1", "custom_roles");
    expect(a).toBe(b);
  });

  it("stays within [0, 100)", () => {
    for (let i = 0; i < 50; i++) {
      const bucket = rolloutBucket(`org-${i}`, "audit_log_export");
      expect(bucket).toBeGreaterThanOrEqual(0);
      expect(bucket).toBeLessThan(100);
    }
  });

  it("differs across orgs (not a constant)", () => {
    const buckets = new Set(
      Array.from({ length: 20 }, (_, i) => rolloutBucket(`org-${i}`, "priority_support")),
    );
    expect(buckets.size).toBeGreaterThan(1);
  });
});
