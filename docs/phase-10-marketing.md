# Phase 10: Marketing

Design reference: docs/roadmap.md PHASE 10, docs/phase-5-customer-crm.md (Referrals, `CustomerCommunication`, loyalty/wallet already live there), docs/phase-8-payments-pos.md (`Coupon` already live there).

## 0. Scope mapping and non-goals

- **Campaign Builder / Email / SMS / WhatsApp** collapse into one `Campaign` entity with a `channel` (`EMAIL`/`SMS`/`WHATSAPP`) and an audience filter, not three separate builders. Email sends for real through the `EmailProvider` abstraction already in this codebase (Resend when configured, console-logging fallback otherwise — ARCHITECTURE.md §9). SMS/WhatsApp get the identical treatment via a new `MessageProvider` abstraction: this app has no Twilio/WhatsApp Business API credentials, so both channels log instead of delivering, the same honest "real interface, console fallback" pattern the email system already uses — not a mocked network call pretending to succeed.
- **Coupons** already shipped in Phase 8 (`Coupon` model, `/settings/coupons`) — nothing new here.
- **Referrals** already shipped in Phase 5 (`CustomerReferral`, `customers.addReferral`) — nothing new here.
- **Birthday Campaigns / Win-back Campaigns** are audience-filter presets on the same `Campaign` entity (`BIRTHDAY_MONTH`, `INACTIVE_DAYS`), not distinct features — the "campaign" concept is the send mechanism, the audience type is what makes it a birthday or win-back campaign.
- **Loyalty Campaigns**: the message template can reference `{{loyaltyPoints}}`/`{{walletBalance}}` placeholders (e.g., "You have {{loyaltyPoints}} points waiting"). A distinct bulk points-granting mechanic is a **non-goal** — `customers.adjustLoyalty` (Phase 5) already exists for that, one customer at a time or scriptable by whoever needs bulk grants; building a second bulk-grant surface here would duplicate it.
- **Review Requests** are just a `Campaign` with one recipient (or a small audience) and a review-link template — not a separate button/flow. Folding it into Campaigns avoids a redundant surface for the same send pipeline.
- **Scheduled / recurring / triggered sends are a non-goal for this phase.** A `Campaign` can be saved as `DRAFT` and sent on demand ("Send now"); there is no background scheduler in this app to fire a campaign automatically at a future time or in response to an event (an appointment cancelling, a birthday arriving) — that's what Phase 14 (Automation Engine) is for. Building a fake "scheduled for later" toggle that nothing ever triggers would be exactly the kind of placeholder this project's golden rules rule out.
- **Social Integrations** are a **non-goal** — real Facebook/Instagram integrations require OAuth app registration with each platform, credentials this environment doesn't have and can't fabricate.

## 1. Data Model

- **`Campaign`**: `organizationId`, `name`, `channel` (`EMAIL`/`SMS`/`WHATSAPP`), `audienceType` (`ALL`/`TAG`/`BIRTHDAY_MONTH`/`INACTIVE_DAYS`), `audienceTag?`, `audienceInactiveDays?`, `subject?` (email only), `body` (template with `{{name}}`/`{{loyaltyPoints}}`/`{{walletBalance}}`), `status` (`DRAFT`/`SENT`), `sentAt?`, `sentCount`, `failedCount`, `createdByUserId`.
- **`CampaignRecipient`**: `campaignId`, `customerId`, `status` (`SENT`/`FAILED`), `error?`, `sentAt`. One row per customer in the resolved audience at send time.
- `CommunicationChannel` (Phase 5) gains `WHATSAPP`. Every send also writes a `CustomerCommunication` row (`direction: OUTBOUND`) so a campaign message shows up in that customer's existing communication timeline — one send pipeline, not two records of the same event.

## 2. API Surface

| Procedure                   | Permission         | Purpose                                                                 |
| --------------------------- | ------------------ | ----------------------------------------------------------------------- |
| `campaigns.list/get`        | `campaigns:view`   | Campaign history.                                                       |
| `campaigns.create`          | `campaigns:manage` | Save a draft.                                                           |
| `campaigns.previewAudience` | `campaigns:manage` | Resolve the audience filter to a count + sample, before sending.        |
| `campaigns.send`            | `campaigns:manage` | Resolve the audience, send to each, record recipients + communications. |
| `campaigns.delete`          | `campaigns:manage` | Remove a draft (not a sent campaign — that's history).                  |

## 3. Permission Registry

`campaigns:view`, `campaigns:manage` — new.

## 4. Testing Plan

Integration tests: audience resolution per type (ALL/TAG/BIRTHDAY_MONTH/INACTIVE_DAYS), template interpolation, email send records a `CustomerCommunication` + `CampaignRecipient`, a customer missing the channel's contact info is recorded `FAILED` without blocking the rest of the batch, sent campaigns can't be deleted, cross-tenant isolation. Live smoke test: build a campaign, preview the audience, send it, verify the customer's communication timeline shows the message and the campaign history shows sent/failed counts.

## 5. Definition of Done

Schema + RLS migration, permissions wired, API surface in §2, campaign builder + history UI, integration tests green, live smoke test passed, clean typecheck/lint/build.
