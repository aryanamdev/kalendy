import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Single-use tokens (password reset, email verification, invites) — ARCHITECTURE.md §4. The raw
 * token is only ever held by the recipient (in a URL/email); the database stores only its SHA-256
 * hash, so a leaked DB dump never yields usable tokens.
 */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const AES_ALGORITHM = "aes-256-gcm";

function getMfaEncryptionKey(): Buffer {
  const key = process.env["MFA_ENCRYPTION_KEY"];
  if (!key) {
    throw new Error("MFA_ENCRYPTION_KEY is not set.");
  }
  const buf = Buffer.from(key, "base64");
  if (buf.length !== 32) {
    throw new Error("MFA_ENCRYPTION_KEY must decode to 32 bytes (AES-256).");
  }
  return buf;
}

/**
 * AES-256-GCM encryption for `MfaMethod.secretEncrypted` (phase-1-foundation.md §1) — a TOTP
 * secret is as sensitive as a password and must never be stored plaintext. Output packs
 * iv:authTag:ciphertext, each base64, colon-joined, so it round-trips through one text column.
 */
export function encryptSecret(plaintext: string): string {
  const key = getMfaEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(AES_ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("base64"), authTag.toString("base64"), ciphertext.toString("base64")].join(
    ":",
  );
}

export function decryptSecret(packed: string): string {
  const key = getMfaEncryptionKey();
  const [ivB64, authTagB64, ciphertextB64] = packed.split(":");
  if (!ivB64 || !authTagB64 || !ciphertextB64) {
    throw new Error("Malformed encrypted secret.");
  }
  const decipher = createDecipheriv(AES_ALGORITHM, key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(authTagB64, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertextB64, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

/**
 * Deterministic feature-flag rollout bucketing (ARCHITECTURE.md §11, phase-1-foundation.md §4.5):
 * the same organization always lands in the same bucket for a given flag, so a rollout never
 * flickers a feature on/off across requests as it ramps from 0 to 100.
 */
export function rolloutBucket(organizationId: string, featureKey: string): number {
  const hash = createHash("sha256").update(`${organizationId}:${featureKey}`).digest();
  // First 4 bytes as an unsigned int, mod 100 — uniform enough for rollout bucketing purposes.
  return hash.readUInt32BE(0) % 100;
}
