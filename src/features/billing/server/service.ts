import { TRPCError } from "@trpc/server";
import { db } from "@/server/db/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { getStripeClient, getStripePriceId } from "@/server/billing/stripe-client";
import { getAppUrl } from "@/lib/app-url";
import { planChangeBlockedReason, type PlanLimits } from "./plan-limits";
import type { z } from "zod";
import type { createCheckoutSessionSchema } from "../schemas";

type CreateCheckoutSessionInput = z.infer<typeof createCheckoutSessionSchema>;

export async function getSubscription(scopedDb: TenantScopedClient) {
  return scopedDb.subscription.findFirst({ include: { plan: true } });
}

export async function listPlans() {
  return db.plan.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
}

export async function listInvoices(scopedDb: TenantScopedClient) {
  const subscription = await scopedDb.subscription.findFirst({ select: { id: true } });
  if (!subscription) return [];
  return db.invoice.findMany({
    where: { subscriptionId: subscription.id },
    orderBy: { issuedAt: "desc" },
  });
}

export async function createCheckoutSession(
  scopedDb: TenantScopedClient,
  organization: { id: string; name: string },
  actorEmail: string,
  input: CreateCheckoutSessionInput,
) {
  const [subscription, targetPlan, activeMemberCount] = await Promise.all([
    scopedDb.subscription.findFirst(),
    db.plan.findUnique({ where: { key: input.planKey } }),
    scopedDb.organizationMember.count({ where: { status: "ACTIVE" } }),
  ]);
  if (!subscription) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "No subscription found for this organization.",
    });
  }
  if (!targetPlan || !targetPlan.isActive) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Plan not found." });
  }

  const blockedReason = planChangeBlockedReason(
    activeMemberCount,
    targetPlan.limits as unknown as PlanLimits,
  );
  if (blockedReason) {
    throw new TRPCError({ code: "BAD_REQUEST", message: blockedReason });
  }

  const stripe = getStripeClient();
  let stripeCustomerId = subscription.stripeCustomerId;
  if (!stripeCustomerId) {
    const customer = await stripe.customers.create({
      name: organization.name,
      email: actorEmail,
      metadata: { organizationId: organization.id },
    });
    stripeCustomerId = customer.id;
    await scopedDb.subscription.update({
      where: { id: subscription.id },
      data: { stripeCustomerId },
    });
  }

  const priceId = getStripePriceId(input.planKey, input.billingCycle);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: stripeCustomerId,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${getAppUrl()}/settings/billing?checkout=success`,
    cancel_url: `${getAppUrl()}/settings/billing?checkout=canceled`,
    subscription_data: { metadata: { organizationId: organization.id, planKey: input.planKey } },
    metadata: { organizationId: organization.id, planKey: input.planKey },
  });

  if (!session.url) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Stripe did not return a checkout URL.",
    });
  }
  return { url: session.url };
}

export async function createPortalSession(scopedDb: TenantScopedClient) {
  const subscription = await scopedDb.subscription.findFirst();
  if (!subscription?.stripeCustomerId) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "No billing account yet — subscribe to a plan first.",
    });
  }

  const stripe = getStripeClient();
  const session = await stripe.billingPortal.sessions.create({
    customer: subscription.stripeCustomerId,
    return_url: `${getAppUrl()}/settings/billing`,
  });
  return { url: session.url };
}
