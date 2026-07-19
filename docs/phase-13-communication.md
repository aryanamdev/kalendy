# Phase 13: Communication

Design reference: docs/roadmap.md PHASE 13, docs/phase-5-customer-crm.md (`CustomerCommunication` already logs one customer's messages — this phase turns that into a real cross-customer inbox rather than replacing it), docs/phase-12-ai-layer.md (AI Replies reuses the same `AiProvider`).

## 0. Scope mapping and non-goals

- **Unified Inbox** is `CustomerCommunication` (Phase 5) viewed org-wide instead of per-customer, with real send capability added — not a new parallel message model. The model already has `channel`/`direction`/`subject`/`body`/`occurredAt`/`customerId`; this phase adds `assignedToUserId?`, `isRead`, and `fileId?` (attachment, reusing the existing `File` model from Phase 1) and gives it a `/inbox` screen.
- **Email / SMS — outbound** are real: sending from the inbox dispatches through the same `EmailProvider`/`MessageProvider` abstractions Phase 10 already built (console fallback without credentials, same honest posture). **WhatsApp** outbound reuses `MessageProvider` too (it already speaks WHATSAPP, Phase 10).
- **WhatsApp / Instagram / Facebook / SMS — inbound, and Website Chat** are **non-goals**. Every one of them needs a receiving webhook wired to a real, credentialed channel this environment doesn't have (a WhatsApp Business API number, a Meta app review, a Twilio SMS number, a public chat widget with its own backend) — building the inbox UI for messages that can never actually arrive would be exactly the kind of placeholder the project's golden rules rule out. What already exists and keeps working: staff can manually log an inbound interaction that happened elsewhere (phone call, in-person, a WhatsApp reply the studio owner read off their own phone) — that's the existing "log a communication" flow from Phase 5, now visible in the org-wide inbox too, not a new feature.
- **AI Replies** is real — reuses Phase 12's `AiProvider` to draft a reply given the thread's history, the same one-shot-generation shape as the other three Phase 12 features.
- **Assign Conversations** is a real `assignedToUserId` on the thread (all messages for one customer are "the conversation" — this app doesn't model separate per-topic threads per customer, one customer's history is one conversation, matching how the existing customer Activity tab already presents it).
- **Internal Notes** are `CustomerCommunication` rows with a `channel` that never dispatches anywhere — visible in the inbox, never sent.
- **Customer Linking** already exists — every row has always required a `customerId` (Phase 5); nothing new to build.
- **Attachments** are real — a `fileId?` reusing the existing presigned-upload flow (Phase 1/8's `FileUploadButton`), not a new upload pipeline.
- **Templates** are a small new `MessageTemplate` model (org-scoped canned responses, name + body) with a picker in the reply composer.

## 1. Data Model

- `CustomerCommunication` (Phase 5) gains: `assignedToUserId?`, `isRead` (default `true` — only inbound-logged rows default `false`), `fileId?`.
- **`MessageTemplate`**: `organizationId`, `name`, `body`, `createdByUserId`.

## 2. API Surface

| Procedure                             | Permission                    | Purpose                                                         |
| ------------------------------------- | ----------------------------- | --------------------------------------------------------------- |
| `inbox.list`                          | `inbox:view`                  | Org-wide communications, filterable by channel/assignee/unread. |
| `inbox.send`                          | `inbox:manage`                | Send (or log an internal note) on a customer's thread.          |
| `inbox.assign`                        | `inbox:manage`                | Assign a thread to a staff member.                              |
| `inbox.markRead`                      | `inbox:manage`                | Clear the unread flag.                                          |
| `ai.suggestReply`                     | `inbox:manage`                | Draft a reply from the thread's recent history.                 |
| `messageTemplates.list/create/delete` | `inbox:view` / `inbox:manage` | Canned responses.                                               |

## 3. Permission Registry

`inbox:view`, `inbox:manage` — new.

## 4. Testing Plan

Integration tests: send dispatches through the right provider per channel and persists a communication row, an internal note never calls a provider, assignment and read-state updates, template CRUD, AI reply draft assembles the right thread context, cross-tenant isolation. Live smoke test: view the inbox, send an email reply, assign a thread, add an internal note, use a template, generate an AI-suggested reply (confirms the "not configured" fallback, same as Phase 12).

## 5. Definition of Done

Schema + RLS migration, permissions wired, API surface in §2, `/inbox` UI, integration tests green, live smoke test passed, clean typecheck/lint/build.
