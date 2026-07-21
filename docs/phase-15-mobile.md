# Phase 15: Mobile

Design reference: docs/roadmap.md PHASE 15. Scoped per the confirmed project decision: a responsive/installable **PWA web experience**, not three separate native apps — this app already serves Owner, Staff, and Customer surfaces (the app shell for the former two, `/book/[orgSlug]` for the latter, phase-6-booking-engine.md) as one responsive Next.js app; Phase 15 makes that experience installable, capable of a graceful offline state, and able to push real notifications to a device — the parts of "mobile" that are actually buildable in this codebase without a native build pipeline (Xcode/Android Studio, app store review) this project has no infrastructure for.

## 0. Scope mapping and non-goals

- **Customer App / Staff App / Owner App** are **already the existing responsive web app** (`src/components/layout/app-shell.tsx` already collapses to a `Sheet`-based mobile nav below `md`; the public booking flow is its own responsive surface). Phase 15 doesn't rebuild these — it makes the existing surface installable and capable of push, which is what "app" actually buys a user on top of a web page.
- **Native mobile apps** (iOS/Android, App Store/Play Store distribution) are a **non-goal** — building real native clients needs platform-specific tooling, store accounts, and review processes that don't exist in this environment; a fake "native-looking" wrapper would be exactly the placeholder the project's golden rules forbid.
- **Offline support** is scoped honestly: this is a live multi-tenant business dashboard, not a static content app — caching API/tRPC responses for offline use would risk showing stale bookings/stock/money data as if it were current, which is worse than no offline mode. The real, honest slice is a cached offline fallback shell (`public/offline.html`) served by the service worker when the network is unreachable, instead of the browser's generic offline error.
- **Push notifications** are real: Web Push via VAPID (`web-push` npm package), the same provider-abstraction pattern as `EmailProvider`/`MessageProvider` — a real `WebPushProvider` when `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` are set, a console-logging `ConsolePushProvider` otherwise. Unlike SMS/WhatsApp (Phase 10), this needs no paid third-party account — VAPID keys are self-generated and free, so it is real from the first `npx web-push generate-vapid-keys` run.

## 1. Data Model

- **`PushSubscription`**: `userId`, `endpoint` (unique — one row per browser/device subscription), `p256dh`, `auth` (the two keys `PushManager.subscribe()` returns). Not tenant-scoped — same posture as `Session`/`User`: a device belongs to a user, not to any one organization.
- **`NotificationPreference.pushEnabled`**: a third column alongside the existing `inAppEnabled`/`emailEnabled`, defaulted `true`, gating whether `notifyOrgMember` includes a push job for that category.

## 2. API Surface

| Procedure          | Permission | Purpose                                                                                                    |
| ------------------ | ---------- | ---------------------------------------------------------------------------------------------------------- |
| `push.publicKey`   | any user   | VAPID public key for `PushManager.subscribe()` (public by design — that's what a VAPID public key is for). |
| `push.subscribe`   | any user   | Upsert a subscription by endpoint.                                                                         |
| `push.unsubscribe` | any user   | Remove the caller's own subscription for one endpoint.                                                     |

`notifyOrgMember` (`src/server/notify.ts`) now returns `{ email, push }` instead of just an `EmailJob | null` — `push` is resolved into an actual send via `sendPushJob()` after the triggering transaction commits, exactly mirroring the pre-existing `sendEmailJob()` pattern (a network call must never happen inside an open DB transaction). A dead subscription (404/410 from the push service) is pruned automatically rather than retried — subscriptions expire routinely, that's expected steady-state cleanup, not an error.

## 3. PWA Shell

- `src/app/manifest.ts` — Next.js's manifest file convention, auto-linked into every page's `<head>`, no manual `<link rel="manifest">` needed.
- `public/sw.js` — a minimal hand-rolled service worker (no Workbox — nothing here needs it): network-first for navigations, falling back to `public/offline.html` only when the network is unreachable; a `push` handler that shows a real system notification from the payload `notify.ts` sends; a `notificationclick` handler that focuses/opens the notification's `linkUrl`.
- `src/components/pwa/register-sw.tsx` — registers `/sw.js` on mount, rendered once from the root layout.
- `viewport.themeColor` in `src/app/layout.tsx` set to Deep Sage, so an installed instance's OS chrome matches the app's own accent.

## 4. Testing Plan

Integration tests: subscribe/unsubscribe/re-subscribe (upsert by endpoint, not duplicate rows), a user can't unsubscribe another user's device. Live smoke test: install-check the manifest, confirm the service worker registers, grant notification permission and subscribe through the real settings UI, confirm a `PushSubscription` row is created, trigger a real `notifyOrgMember` event (a role change) and confirm it doesn't throw with a subscription on file.

## 5. Definition of Done

Schema migration (no RLS — not tenant-scoped, matching `Session`), `PushProvider` abstraction wired into `notify.ts` and the automation engine's `NOTIFY_OWNER` action, manifest + service worker + offline shell, notification-preferences UI extended with a push toggle and a device subscribe/unsubscribe control, integration tests green, live smoke test passed, clean typecheck/lint/build.
