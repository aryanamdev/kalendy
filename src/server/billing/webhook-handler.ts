import type Stripe from "stripe";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { mapStripeStatus } from "./status-map";
import { mapStripeInvoiceStatus } from "./invoice-status-map";
import { getStripeClient } from "./stripe-client";

/**
 * phase-1-foundation.md §4.4: the webhook is the source of truth for subscription state, never
 * the client-side checkout redirect. Idempotent — `ProcessedWebhookEvent` is written in the same
 * transaction as the state change, so a retried delivery (Stripe retries on any non-2xx) is a
 * no-op the second time.
 *
 * `Subscription` sits behind strict (non-nullable) RLS keyed on `app.current_org_id`
 * (ARCHITECTURE.md §2) — unlike `AuditLog`/`Notification`, that policy has no platform-admin
 * bypass, so a webhook (which has no org session to inherit) must resolve the organization id
 * from Stripe's own metadata *before* touching the database, then run every DB operation for
 * that event inside `withOrgContext` for that org. There's no other way to reach a tenant-scoped
 * row from a non-tenant request.
 */
export async function handleStripeWebhookEvent(event: Stripe.Event): Promise<void> {
  const alreadyProcessed = await db.processedWebhookEvent.findUnique({
    where: { stripeEventId: event.id },
  });
  if (alreadyProcessed) return;

  const organizationId = await resolveOrganizationId(event);
  if (!organizationId) {
    // No tenant to attribute this event to (e.g. a Stripe object we don't create, or metadata
    // that predates this deployment) — still record that we've seen it, so Stripe stops retrying.
    await db.processedWebhookEvent.create({ data: { stripeEventId: event.id } });
    return;
  }

  await withOrgContext(organizationId, async (scopedDb) => {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const stripeSubscriptionId =
          typeof session.subscription === "string"
            ? session.subscription
            : session.subscription?.id;
        if (stripeSubscriptionId) {
          const stripeSub = await getStripeClient().subscriptions.retrieve(stripeSubscriptionId);
          await applyStripeSubscription(scopedDb, organizationId, stripeSub);
        }
        break;
      }
      case "customer.subscription.updated": {
        await applyStripeSubscription(scopedDb, organizationId, event.data.object);
        break;
      }
      case "customer.subscription.deleted": {
        await scopedDb.subscription.updateMany({
          where: { stripeSubscriptionId: event.data.object.id },
          data: { status: "CANCELED" },
        });
        break;
      }
      case "invoice.paid":
      case "invoice.finalized":
      case "invoice.payment_failed": {
        await applyStripeInvoice(scopedDb, organizationId, event.data.object, event.type);
        break;
      }
      default:
        break;
    }

    await scopedDb.processedWebhookEvent.create({ data: { stripeEventId: event.id } });
  });
}

/** Stripe's own object metadata is the source of truth for which org an event belongs to — set
 * at creation time in features/billing/server/service.ts (`createCheckoutSession`). */
async function resolveOrganizationId(event: Stripe.Event): Promise<string | null> {
  switch (event.type) {
    case "checkout.session.completed":
      return event.data.object.metadata?.["organizationId"] ?? null;
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return event.data.object.metadata?.["organizationId"] ?? null;
    case "invoice.paid":
    case "invoice.finalized":
    case "invoice.payment_failed": {
      const invoice = event.data.object;
      const stripeSubscriptionId =
        typeof invoice.parent?.subscription_details?.subscription === "string"
          ? invoice.parent.subscription_details.subscription
          : invoice.parent?.subscription_details?.subscription?.id;
      if (!stripeSubscriptionId) return null;
      const stripeSub = await getStripeClient().subscriptions.retrieve(stripeSubscriptionId);
      return stripeSub.metadata?.["organizationId"] ?? null;
    }
    default:
      return null;
  }
}

async function applyStripeSubscription(
  scopedDb: TenantScopedClient,
  organizationId: string,
  stripeSub: Stripe.Subscription,
) {
  const item = stripeSub.items.data[0];
  await scopedDb.subscription.updateMany({
    where: { organizationId },
    data: {
      stripeSubscriptionId: stripeSub.id,
      status: mapStripeStatus(stripeSub.status),
      currentPeriodStart: item ? new Date(item.current_period_start * 1000) : undefined,
      currentPeriodEnd: item ? new Date(item.current_period_end * 1000) : undefined,
      cancelAtPeriodEnd: stripeSub.cancel_at_period_end,
    },
  });
}

async function applyStripeInvoice(
  scopedDb: TenantScopedClient,
  organizationId: string,
  invoice: Stripe.Invoice,
  eventType: "invoice.paid" | "invoice.finalized" | "invoice.payment_failed",
) {
  const subscription = await scopedDb.subscription.findFirst({ where: { organizationId } });
  if (!subscription) return;

  await scopedDb.invoice.upsert({
    where: { stripeInvoiceId: invoice.id },
    create: {
      subscriptionId: subscription.id,
      stripeInvoiceId: invoice.id!,
      amountDueMinor: invoice.amount_due,
      amountPaidMinor: invoice.amount_paid,
      currency: invoice.currency.toUpperCase(),
      status: mapStripeInvoiceStatus(invoice.status),
      issuedAt: new Date(invoice.created * 1000),
      dueAt: invoice.due_date ? new Date(invoice.due_date * 1000) : null,
      paidAt: invoice.status === "paid" ? new Date() : null,
      hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
      pdfUrl: invoice.invoice_pdf ?? null,
    },
    update: {
      amountDueMinor: invoice.amount_due,
      amountPaidMinor: invoice.amount_paid,
      status: mapStripeInvoiceStatus(invoice.status),
      paidAt: invoice.status === "paid" ? new Date() : null,
      hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
      pdfUrl: invoice.invoice_pdf ?? null,
    },
  });

  if (eventType === "invoice.payment_failed") {
    await recordAudit(scopedDb, {
      organizationId,
      actorUserId: null,
      actorType: "SYSTEM",
      action: "subscription.past_due",
      entityType: "Subscription",
      entityId: subscription.id,
    });
  }
}
