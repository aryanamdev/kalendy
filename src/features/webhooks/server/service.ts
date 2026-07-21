import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { generateToken } from "@/lib/crypto";
import type { z } from "zod";
import type { createWebhookSchema, toggleWebhookSchema } from "../schemas";

type CreateWebhookInput = z.infer<typeof createWebhookSchema>;
type ToggleWebhookInput = z.infer<typeof toggleWebhookSchema>;

const WEBHOOK_SELECT = {
  id: true,
  url: true,
  eventTypes: true,
  isActive: true,
  createdAt: true,
} as const;

const PRIVATE_HOSTS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^\[?::1\]?$/,
  /^0\.0\.0\.0$/,
];

/**
 * A rejection here is the first line of SSRF defense — a webhook URL is developer-controlled but
 * fires from *our* servers, so it must not be usable to make our infrastructure request its own
 * internal/private endpoints. This is a creation-time hostname/scheme check, not a full
 * redirect-following/DNS-rebinding-proof guard (that would need a resolving HTTP client) — a
 * reasonable first line, not the last word; `NODE_ENV !== "production"` relaxes it for local dev
 * so the webhook feature is actually testable against a local receiver.
 */
function isSafeWebhookUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  const isDev = process.env["NODE_ENV"] !== "production";
  if (url.protocol !== "https:" && !(isDev && url.protocol === "http:")) return false;
  if (!isDev && PRIVATE_HOSTS.some((pattern) => pattern.test(url.hostname))) return false;
  return true;
}

export async function listWebhooks(scopedDb: TenantScopedClient) {
  return scopedDb.webhookEndpoint.findMany({
    select: WEBHOOK_SELECT,
    orderBy: { createdAt: "desc" },
  });
}

/** Returns the signing secret alongside the row — shown once, at creation, never again. */
export async function createWebhook(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateWebhookInput,
) {
  if (!isSafeWebhookUrl(input.url)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "That URL can't be used for a webhook — it must be a public https:// address.",
    });
  }

  const secret = `whsec_${generateToken()}`;
  return scopedDb.$transaction(async (tx) => {
    const created = await tx.webhookEndpoint.create({
      data: {
        organizationId,
        url: input.url,
        secret,
        eventTypes: input.eventTypes,
        createdByUserId: actorUserId,
      },
      select: { ...WEBHOOK_SELECT, secret: true },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "webhook.created",
      entityType: "WebhookEndpoint",
      entityId: created.id,
      after: { url: created.url, eventTypes: created.eventTypes },
    });
    return created;
  });
}

export async function toggleWebhook(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: ToggleWebhookInput,
) {
  const endpoint = await scopedDb.webhookEndpoint.findFirst({
    where: { id: input.webhookEndpointId },
  });
  if (!endpoint) throw new TRPCError({ code: "NOT_FOUND", message: "Webhook endpoint not found." });

  return scopedDb.$transaction(async (tx) => {
    const updated = await tx.webhookEndpoint.update({
      where: { id: input.webhookEndpointId },
      data: { isActive: input.isActive },
      select: WEBHOOK_SELECT,
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: input.isActive ? "webhook.activated" : "webhook.deactivated",
      entityType: "WebhookEndpoint",
      entityId: input.webhookEndpointId,
    });
    return updated;
  });
}

export async function deleteWebhook(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  webhookEndpointId: string,
) {
  const endpoint = await scopedDb.webhookEndpoint.findFirst({ where: { id: webhookEndpointId } });
  if (!endpoint) throw new TRPCError({ code: "NOT_FOUND", message: "Webhook endpoint not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.webhookEndpoint.delete({ where: { id: webhookEndpointId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "webhook.deleted",
      entityType: "WebhookEndpoint",
      entityId: webhookEndpointId,
      before: { url: endpoint.url },
    });
  });
}

export async function listDeliveries(scopedDb: TenantScopedClient, webhookEndpointId: string) {
  return scopedDb.webhookDelivery.findMany({
    where: { webhookEndpointId },
    orderBy: { deliveredAt: "desc" },
    take: 50,
  });
}
