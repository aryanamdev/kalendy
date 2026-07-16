import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { SignedUploadUrl, StorageObjectHead, StorageProvider } from "./provider";

const UPLOAD_URL_TTL_SECONDS = 5 * 60;

export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;

  constructor(
    private readonly bucket: string,
    private readonly publicUrlBase: string,
    clientConfig: { endpoint: string; region: string; forcePathStyle: boolean },
    credentials: { accessKeyId: string; secretAccessKey: string },
  ) {
    this.client = new S3Client({
      endpoint: clientConfig.endpoint,
      region: clientConfig.region,
      forcePathStyle: clientConfig.forcePathStyle,
      credentials,
    });
  }

  async createSignedUploadUrl(params: {
    key: string;
    contentType: string;
    maxSizeBytes: number;
  }): Promise<SignedUploadUrl> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ContentType: params.contentType,
      ContentLength: params.maxSizeBytes,
    });
    const url = await getSignedUrl(this.client, command, { expiresIn: UPLOAD_URL_TTL_SECONDS });
    return { url, expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000) };
  }

  async headObject(key: string): Promise<StorageObjectHead | null> {
    try {
      const result = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return {
        sizeBytes: result.ContentLength ?? 0,
        contentType: result.ContentType,
        etag: result.ETag?.replaceAll('"', ""),
      };
    } catch (error) {
      if (isNotFoundError(error)) return null;
      throw error;
    }
  }

  async readObjectPrefix(key: string, byteLength: number): Promise<Buffer> {
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${byteLength - 1}` }),
    );
    const bytes = await result.Body?.transformToByteArray();
    return Buffer.from(bytes ?? []);
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  publicUrl(key: string): string {
    return `${this.publicUrlBase}/${key}`;
  }
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    ("name" in error ? (error as { name?: string }).name === "NotFound" : false)
  );
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

export const storageProvider: StorageProvider = new S3StorageProvider(
  requireEnv("STORAGE_BUCKET"),
  requireEnv("STORAGE_PUBLIC_URL"),
  {
    endpoint: requireEnv("STORAGE_ENDPOINT"),
    region: requireEnv("STORAGE_REGION"),
    forcePathStyle: process.env["STORAGE_FORCE_PATH_STYLE"] === "true",
  },
  {
    accessKeyId: requireEnv("STORAGE_ACCESS_KEY_ID"),
    secretAccessKey: requireEnv("STORAGE_SECRET_ACCESS_KEY"),
  },
);
