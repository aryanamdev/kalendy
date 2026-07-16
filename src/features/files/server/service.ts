import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { fileTypeFromBuffer } from "file-type";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { storageProvider } from "@/server/storage/s3-provider";
import { recordAudit } from "@/server/audit";
import { slugify } from "@/lib/slug";
import { ALLOWED_MIME_TYPES } from "../schemas";
import type { z } from "zod";
import type { createUploadUrlSchema } from "../schemas";

type CreateUploadUrlInput = z.infer<typeof createUploadUrlSchema>;
type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

// file-type can't sniff plain-text formats (no magic bytes) — those are trusted at the declared
// mimeType; every binary format in the allowlist must round-trip through detection.
const SNIFFABLE_TYPES: Set<AllowedMimeType> = new Set(
  ALLOWED_MIME_TYPES.filter((t) => t !== "text/csv" && t !== "text/plain"),
);
const SNIFF_PREFIX_BYTES = 4100;

export async function createUploadUrl(
  scopedDb: TenantScopedClient,
  organizationId: string,
  uploadedByUserId: string,
  input: CreateUploadUrlInput,
) {
  const storageKey = `${organizationId}/${randomUUID()}-${slugify(input.filename)}`;

  const { url } = await storageProvider.createSignedUploadUrl({
    key: storageKey,
    contentType: input.mimeType,
    maxSizeBytes: input.sizeBytes,
  });

  const file = await scopedDb.file.create({
    data: {
      organizationId,
      uploadedByUserId,
      storageKey,
      originalFilename: input.filename,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      checksum: "",
      status: "PENDING",
    },
  });

  return { uploadUrl: url, fileId: file.id, storageKey };
}

export async function confirmUpload(scopedDb: TenantScopedClient, fileId: string) {
  const file = await scopedDb.file.findFirst({ where: { id: fileId } });
  if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "File not found." });
  if (file.status !== "PENDING") {
    throw new TRPCError({ code: "CONFLICT", message: "This file was already confirmed." });
  }

  const head = await storageProvider.headObject(file.storageKey);
  if (!head || head.sizeBytes > file.sizeBytes) {
    await failUpload(scopedDb, file.id, file.storageKey);
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Upload didn't complete or exceeded the declared size.",
    });
  }

  if (SNIFFABLE_TYPES.has(file.mimeType as AllowedMimeType)) {
    const prefix = await storageProvider.readObjectPrefix(file.storageKey, SNIFF_PREFIX_BYTES);
    const detected = await fileTypeFromBuffer(prefix);
    if (!detected || detected.mime !== file.mimeType) {
      await failUpload(scopedDb, file.id, file.storageKey);
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "The uploaded file's contents don't match its declared type.",
      });
    }
  }

  await scopedDb.file.update({
    where: { id: file.id },
    data: { status: "READY", sizeBytes: head.sizeBytes, checksum: head.etag ?? "" },
  });
  return { ...file, status: "READY" as const, url: storageProvider.publicUrl(file.storageKey) };
}

async function failUpload(scopedDb: TenantScopedClient, fileId: string, storageKey: string) {
  await scopedDb.file.update({ where: { id: fileId }, data: { status: "FAILED" } });
  await storageProvider.deleteObject(storageKey).catch(() => undefined);
}

export async function deleteFile(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  fileId: string,
) {
  const file = await scopedDb.file.findFirst({ where: { id: fileId } });
  if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "File not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.file.update({
      where: { id: fileId },
      data: { status: "DELETED", deletedAt: new Date() },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "file.deleted",
      entityType: "File",
      entityId: fileId,
    });
  });
  await storageProvider.deleteObject(file.storageKey).catch(() => undefined);
}

/** Garbage-collects abandoned uploads — phase-1-foundation.md §4.8. No cron scheduler exists yet
 * in this codebase (deferred alongside the MFA-enrollment GC, see auth/service.ts's self-cleaning
 * note); this is the function a scheduled job will call once one does. */
export async function gcAbandonedUploads(scopedDb: TenantScopedClient) {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const stale = await scopedDb.file.findMany({
    where: { status: "PENDING", createdAt: { lt: cutoff } },
  });
  for (const file of stale) {
    await scopedDb.file.update({ where: { id: file.id }, data: { status: "FAILED" } });
    await storageProvider.deleteObject(file.storageKey).catch(() => undefined);
  }
  return stale.length;
}
