import { db } from "@/server/db/client";
import { recordAudit } from "@/server/audit";
import { getStripeClient, getStripeWebhookSecret } from "@/server/billing/stripe-client";
import { handleStripeWebhookEvent } from "@/server/billing/webhook-handler";

/**
 * ARCHITECTURE.md §4: signature verification happens before any parsing — an invalid signature
 * is a 400 and a security-audit log entry, never reaches business logic. Not a tRPC procedure:
 * Stripe posts here directly, so this is a plain Next.js route handler (phase-1-foundation.md §3).
 */
export async function POST(req: Request) {
  const signature = req.headers.get("stripe-signature");
  const rawBody = await req.text();

  if (!signature) {
    return new Response("Missing signature", { status: 400 });
  }

  let event;
  try {
    event = getStripeClient().webhooks.constructEvent(rawBody, signature, getStripeWebhookSecret());
  } catch (error) {
    await recordAudit(db, {
      organizationId: null,
      actorUserId: null,
      actorType: "SYSTEM",
      action: "security.webhook_signature_invalid",
      entityType: "StripeWebhook",
      entityId: "unknown",
      metadata: { error: error instanceof Error ? error.message : String(error) },
    });
    return new Response("Invalid signature", { status: 400 });
  }

  try {
    await handleStripeWebhookEvent(event);
  } catch (error) {
    // Pre-launch audit (2026-07-18): this call was previously unguarded, so a processing failure
    // (DB error, a failed Stripe API call inside the handler) threw uncaught, returned a bare
    // 500, and left no record beyond Stripe's own retry dashboard — distinct from, and previously
    // conflated with, the signature-failure case above which *was* audited. Recording it here,
    // then still returning 500, keeps Stripe's retry behavior (ARCHITECTURE.md §4) while making
    // the failure visible in this app's own audit trail, not just a third party's.
    await recordAudit(db, {
      organizationId: null,
      actorUserId: null,
      actorType: "SYSTEM",
      action: "billing.webhook_processing_failed",
      entityType: "StripeWebhook",
      entityId: event.id,
      metadata: {
        eventType: event.type,
        error: error instanceof Error ? error.message : String(error),
      },
    });
    return new Response("Webhook processing failed", { status: 500 });
  }

  return new Response(null, { status: 200 });
}
