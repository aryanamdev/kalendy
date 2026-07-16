import Stripe from "stripe";

/**
 * Billing degrades gracefully without Stripe configured (phase-1-foundation.md §4.4): local dev
 * and CI don't need real Stripe keys for the rest of the app to work, but any billing mutation
 * throws a clear, honest error instead of silently no-opping or faking a successful checkout.
 */
let cached: Stripe | null = null;

export function getStripeClient(): Stripe {
  if (cached) return cached;
  const secretKey = process.env["STRIPE_SECRET_KEY"];
  if (!secretKey) {
    throw new Error("Billing isn't configured on this deployment (STRIPE_SECRET_KEY is unset).");
  }
  cached = new Stripe(secretKey);
  return cached;
}

export interface StripePriceIds {
  monthly: string;
  yearly: string;
}

export function getStripePriceId(planKey: string, billingCycle: "MONTHLY" | "YEARLY"): string {
  const raw = process.env["STRIPE_PRICE_IDS"] ?? "{}";
  const map = JSON.parse(raw) as Record<string, StripePriceIds>;
  const entry = map[planKey];
  const priceId = billingCycle === "MONTHLY" ? entry?.monthly : entry?.yearly;
  if (!priceId) {
    throw new Error(`No Stripe price configured for plan "${planKey}" (${billingCycle}).`);
  }
  return priceId;
}

export function getStripeWebhookSecret(): string {
  const secret = process.env["STRIPE_WEBHOOK_SECRET"];
  if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET is not set.");
  return secret;
}
