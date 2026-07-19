import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import { handleStripeWebhookEvent } from "../webhook-handler";

/**
 * `customer.subscription.updated`/`.deleted` never call the Stripe API (unlike
 * `checkout.session.completed`/`invoice.*`, which retrieve the live object) — so these are the
 * event types this suite can exercise without live Stripe credentials.
 */
function fakeEvent(
  id: string,
  type: "customer.subscription.updated" | "customer.subscription.deleted",
  subscription: Partial<Stripe.Subscription> & { id: string; metadata: Record<string, string> },
): Stripe.Event {
  return {
    id,
    type,
    data: { object: subscription as Stripe.Subscription },
  } as unknown as Stripe.Event;
}

describe("Stripe webhook handler", () => {
  beforeEach(async () => {
    await db.processedWebhookEvent.deleteMany({});
    await db.session.deleteMany({});
    await db.organizationMember.deleteMany({});
    await db.rolePermission.deleteMany({});
    await db.role.deleteMany({});
    await db.subscription.deleteMany({});
    await db.organization.deleteMany({});
    await db.emailVerificationToken.deleteMany({});
    await db.user.deleteMany({});
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  async function setupOrg() {
    const { user, session } = await authService.registerUser(
      { name: "Owner", email: "webhook-owner@test.local", password: "correct-horse-battery-93!" },
      freshMeta(),
    );
    await db.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
    const org = await orgService.createOrganization(
      { ...user, emailVerified: new Date() },
      session.sessionToken,
      { name: "Webhook Co", timezone: "UTC", defaultCurrency: "USD" },
    );
    return org;
  }

  it("applies a subscription.updated event to the matching org's Subscription row", async () => {
    const org = await setupOrg();
    const event = fakeEvent("evt_1", "customer.subscription.updated", {
      id: "sub_123",
      status: "active",
      cancel_at_period_end: false,
      metadata: { organizationId: org.id },
      items: {
        object: "list",
        data: [
          {
            current_period_start: Math.floor(Date.now() / 1000),
            current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
          },
        ],
      } as unknown as Stripe.Subscription["items"],
    });

    await handleStripeWebhookEvent(event);

    const subscription = await withOrgContext(org.id, (tx) => tx.subscription.findFirstOrThrow());
    expect(subscription.status).toBe("ACTIVE");
    expect(subscription.stripeSubscriptionId).toBe("sub_123");
  });

  it("is idempotent: replaying the same event id is a no-op the second time", async () => {
    const org = await setupOrg();
    const event = fakeEvent("evt_replay", "customer.subscription.deleted", {
      id: "sub_456",
      metadata: { organizationId: org.id },
    });

    // First: make the subscription resolvable by stripeSubscriptionId, then cancel it.
    await withOrgContext(org.id, (tx) =>
      tx.subscription.updateMany({
        where: { organizationId: org.id },
        data: { stripeSubscriptionId: "sub_456" },
      }),
    );
    await handleStripeWebhookEvent(event);

    const afterFirst = await withOrgContext(org.id, (tx) => tx.subscription.findFirstOrThrow());
    expect(afterFirst.status).toBe("CANCELED");

    // Mutate the row directly to prove a replay doesn't touch it again.
    await withOrgContext(org.id, (tx) =>
      tx.subscription.updateMany({ where: { organizationId: org.id }, data: { status: "ACTIVE" } }),
    );
    await handleStripeWebhookEvent(event);

    const afterReplay = await withOrgContext(org.id, (tx) => tx.subscription.findFirstOrThrow());
    expect(afterReplay.status).toBe("ACTIVE"); // untouched by the replayed event

    const processedCount = await db.processedWebhookEvent.count({
      where: { stripeEventId: "evt_replay" },
    });
    expect(processedCount).toBe(1);
  });

  it("records but no-ops an event with no resolvable organizationId in metadata", async () => {
    const event = fakeEvent("evt_no_org", "customer.subscription.updated", {
      id: "sub_orphan",
      status: "active",
      cancel_at_period_end: false,
      metadata: {},
    });

    await expect(handleStripeWebhookEvent(event)).resolves.toBeUndefined();

    const processed = await db.processedWebhookEvent.findUnique({
      where: { stripeEventId: "evt_no_org" },
    });
    expect(processed).not.toBeNull();
  });

  it("an event type outside the handled switch still records processedWebhookEvent without throwing", async () => {
    // payment_intent.succeeded isn't in resolveOrganizationId's switch either, so this exercises
    // the same "unresolvable org" early-return as the no-metadata case above, via a genuinely
    // unhandled event type rather than a missing field on a handled one.
    const event = {
      id: "evt_unhandled_type",
      type: "payment_intent.succeeded",
      data: { object: { id: "pi_1" } },
    } as unknown as Stripe.Event;

    await expect(handleStripeWebhookEvent(event)).resolves.toBeUndefined();

    const processed = await db.processedWebhookEvent.findUnique({
      where: { stripeEventId: "evt_unhandled_type" },
    });
    expect(processed).not.toBeNull();
  });
});
