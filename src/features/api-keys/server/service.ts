import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { generateToken, hashToken } from "@/lib/crypto";
import type { z } from "zod";
import type { createApiKeySchema } from "../schemas";

type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

const API_KEY_SELECT = {
  id: true,
  name: true,
  keyPrefix: true,
  lastUsedAt: true,
  revokedAt: true,
  createdAt: true,
} as const;

export async function listApiKeys(scopedDb: TenantScopedClient) {
  return scopedDb.apiKey.findMany({ select: API_KEY_SELECT, orderBy: { createdAt: "desc" } });
}

/** Returns the raw key alongside the row — the only time it's ever available, never again after this. */
export async function createApiKey(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateApiKeyInput,
) {
  const rawKey = `ao_live_${generateToken()}`;
  const hashedKey = hashToken(rawKey);
  const keyPrefix = rawKey.slice(0, 12);

  const key = await scopedDb.$transaction(async (tx) => {
    const created = await tx.apiKey.create({
      data: {
        organizationId,
        name: input.name,
        keyPrefix,
        hashedKey,
        createdByUserId: actorUserId,
      },
      select: API_KEY_SELECT,
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "api_key.created",
      entityType: "ApiKey",
      entityId: created.id,
      after: { name: created.name, keyPrefix },
    });
    return created;
  });

  return { ...key, rawKey };
}

export async function revokeApiKey(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  apiKeyId: string,
) {
  const key = await scopedDb.apiKey.findFirst({ where: { id: apiKeyId } });
  if (!key) throw new TRPCError({ code: "NOT_FOUND", message: "API key not found." });
  if (key.revokedAt) return;

  await scopedDb.$transaction(async (tx) => {
    await tx.apiKey.update({ where: { id: apiKeyId }, data: { revokedAt: new Date() } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "api_key.revoked",
      entityType: "ApiKey",
      entityId: apiKeyId,
      before: { name: key.name },
    });
  });
}
