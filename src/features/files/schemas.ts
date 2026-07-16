import { z } from "zod";

/** Phase 1's file surface (avatars, org logos, general attachments) — not an exhaustive
 * document-management allowlist, expanded as later phases need more types. */
export const ALLOWED_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/csv",
  "text/plain",
] as const;

export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB

export const createUploadUrlSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  mimeType: z.enum(ALLOWED_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
});

export const confirmUploadSchema = z.object({
  fileId: z.uuid(),
});

export const deleteFileSchema = z.object({
  fileId: z.uuid(),
});
