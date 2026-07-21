import { createHmac } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import type { WorkflowTriggerType, TriggerContext } from "@/server/automation/run";

/**
 * Fires every active webhook subscribed to `eventType` — the same real domain events Phase 14's
 * `runWorkflows` fires on (reuses its `WorkflowTriggerType`/`TriggerContext` types, since a
 * webhook and a workflow trigger on exactly the same thing happening). Called after the
 * triggering transaction commits, same rule as `runWorkflows` and `sendEmailJob`: this makes a
 * real network call and must never run inside an open DB transaction.
 */
export async function dispatchWebhooks(
  scopedDb: TenantScopedClient,
  organizationId: string,
  eventType: WorkflowTriggerType,
  context: TriggerContext,
): Promise<void> {
  const endpoints = await scopedDb.webhookEndpoint.findMany({
    where: { isActive: true, eventTypes: { has: eventType } },
  });
  if (endpoints.length === 0) return;

  const payload = { event: eventType, data: context, timestamp: new Date().toISOString() };
  const body = JSON.stringify(payload);

  for (const endpoint of endpoints) {
    const signature = createHmac("sha256", endpoint.secret).update(body).digest("hex");
    let statusCode: number | null = null;
    let success = false;
    let error: string | undefined;
    try {
      const res = await fetch(endpoint.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-AppointmentOS-Signature": `sha256=${signature}`,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      statusCode = res.status;
      success = res.ok;
      if (!res.ok) error = `Endpoint responded with HTTP ${res.status}.`;
    } catch (err) {
      error = err instanceof Error ? err.message : "Request failed.";
    }
    await scopedDb.webhookDelivery.create({
      data: {
        organizationId,
        webhookEndpointId: endpoint.id,
        eventType,
        payload: payload as unknown as Prisma.InputJsonValue,
        statusCode,
        success,
        error,
      },
    });
  }
}
