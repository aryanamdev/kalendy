export interface PushSubscriptionTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SendPushParams {
  subscription: PushSubscriptionTarget;
  title: string;
  body: string;
  linkUrl?: string;
}

/**
 * Web Push (phase-15-mobile.md §0) — one real interface, two implementations, same posture as
 * EmailProvider: a real VAPID-signed implementation when VAPID keys are configured, a
 * console-logging fallback otherwise. Unlike SMS/WhatsApp (Phase 10), Web Push needs no paid
 * third-party account — VAPID keys are self-generated and the push service (FCM/Mozilla/etc.) is
 * free, so this is real from the first `npx web-push generate-vapid-keys` run, not a permanent
 * stub.
 */
export interface PushProvider {
  send(params: SendPushParams): Promise<void>;
}
