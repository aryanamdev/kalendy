/**
 * Object storage — ARCHITECTURE.md §10. Direct-to-storage upload: the client PUTs bytes straight
 * to storage via a signed URL, never proxying through the Next.js server (phase-1-foundation.md
 * §4.8). One interface, one S3-compatible implementation that works identically against MinIO
 * (local dev, docker-compose) and real AWS S3 (production) — no mocked storage layer.
 */
export interface SignedUploadUrl {
  url: string;
  expiresAt: Date;
}

export interface StorageObjectHead {
  sizeBytes: number;
  contentType: string | undefined;
  etag: string | undefined;
}

export interface StorageProvider {
  createSignedUploadUrl(params: {
    key: string;
    contentType: string;
    maxSizeBytes: number;
  }): Promise<SignedUploadUrl>;
  headObject(key: string): Promise<StorageObjectHead | null>;
  /** First `byteLength` bytes — used for magic-byte content sniffing before a PENDING file is
   * trusted (ARCHITECTURE.md §4), without downloading the whole object. */
  readObjectPrefix(key: string, byteLength: number): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
  publicUrl(key: string): string;
}
