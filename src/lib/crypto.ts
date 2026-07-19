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

function getEncryptionKey(envVar: string): Buffer {
  const key = process.env[envVar];
  if (!key) {
    throw new Error(`${envVar} is not set.`);
  }
  const buf = Buffer.from(key, "base64");
  if (buf.length !== 32) {
    throw new Error(`${envVar} must decode to 32 bytes (AES-256).`);
  }
  return buf;
}

/** Output packs iv:authTag:ciphertext, each base64, colon-joined, so it round-trips through one text column. */
function encryptWithKey(key: Buffer, plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(AES_ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("base64"), authTag.toString("base64"), ciphertext.toString("base64")].join(
    ":",
  );
}

function decryptWithKey(key: Buffer, packed: string): string {
  const [ivB64, authTagB64, ciphertextB64] = packed.split(":");
  if (!ivB64 || !authTagB64 || !ciphertextB64) {
    throw new Error("Malformed encrypted value.");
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
 * AES-256-GCM encryption for `MfaMethod.secretEncrypted` (phase-1-foundation.md §1) — a TOTP
 * secret is as sensitive as a password and must never be stored plaintext.
 */
export function encryptSecret(plaintext: string): string {
  return encryptWithKey(getEncryptionKey("MFA_ENCRYPTION_KEY"), plaintext);
}

export function decryptSecret(packed: string): string {
  return decryptWithKey(getEncryptionKey("MFA_ENCRYPTION_KEY"), packed);
}

/**
 * AES-256-GCM encryption for customer PII/PHI fields (medical notes, allergies —
 * ARCHITECTURE.md §5 data minimization: these are called out explicitly for column-level
 * encryption, not "add it later"). Separate key from MFA so the two data classes can be rotated
 * independently.
 */
export function encryptPii(plaintext: string): string {
  return encryptWithKey(getEncryptionKey("PII_ENCRYPTION_KEY"), plaintext);
}

export function decryptPii(packed: string): string {
  return decryptWithKey(getEncryptionKey("PII_ENCRYPTION_KEY"), packed);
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
