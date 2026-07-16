import type Stripe from "stripe";
import type { SubStatus } from "@/generated/prisma/enums";

/** Stripe's subscription status vocabulary is wider than ours — collapse to our enum, pure
 * function so it's unit-testable without a Stripe client. */
export function mapStripeStatus(stripeStatus: Stripe.Subscription.Status): SubStatus {
  switch (stripeStatus) {
    case "trialing":
      return "TRIALING";
    case "active":
      return "ACTIVE";
    case "past_due":
    case "unpaid":
    case "incomplete":
      return "PAST_DUE";
    case "canceled":
    case "incomplete_expired":
      return "CANCELED";
    case "paused":
      return "PAUSED";
    default:
      return "PAST_DUE";
  }
}
