# Phase 16: Platform

Design reference: docs/roadmap.md PHASE 16. Scoped per the confirmed project decision: a real **public REST API + webhooks + API keys**, not a marketplace/SDK/white-label/multi-currency system — those need a developer ecosystem (published SDKs, a reviewed marketplace listing process, per-tenant custom branding infrastructure) this single-codebase session can't stand up honestly. The buildable slice is the actual foundation every one of those would sit on: a real authenticated API surface and real outbound event delivery.

## 0. Scope mapping and non-goals

- **Public API** is real: bearer-key authenticated REST endpoints (`/api/v1/customers`, `/api/v1/appointments`) that call the exact same service functions (`customersService.createCustomer`, `appointmentsService.listRange`, ...) the tRPC app itself uses — a third-party integration and the in-app UI can never drift apart, because they're the same code path. Scoped to two resources (customers, appointments; read + create) rather than every domain object — a bounded, honest slice over a hollow "we have an API for everything" surface with untested edges.
- **Webhooks** are real: outbound, HMAC-signed HTTP POSTs on the same five domain events Phase 14's automation engine fires on (`APPOINTMENT_CANCELLED`/`APPOINTMENT_COMPLETED`/`CUSTOMER_CREATED`/`ORDER_COMPLETED`/`LOW_STOCK`) — reuses `WorkflowTriggerType`/`TriggerContext` from `src/server/automation/run.ts` rather than inventing a second event taxonomy for the same real things happening.
- **API Keys** are real: SHA-256-hashed (never stored in reversible form — same posture as password-reset/invite tokens), shown once at creation.
- **SDK** is a **non-goal** — a published, versioned client library needs a release/distribution pipeline (npm publish, semver, docs site) this doesn't have; the REST API itself is the integration surface, callable from any HTTP client today.
- **Marketplace / third-party integrations directory / White Label** are a **non-goal** — these need a review/listing process and per-tenant branding infrastructure that don't exist; building a fake "browse integrations" page with nothing behind it would be exactly the placeholder the project's golden rules forbid.
- **Multi-language / Multi-currency** are a **non-goal** for this phase — `Organization.defaultCurrency` already exists as a display field from Phase 1, but full multi-currency (conversion, per-transaction currency, FX-aware reporting) and i18n (translated UI strings) are each their own large body of work orthogonal to "platform," not a natural extension of API keys/webhooks.

## 1. Data Model

- **`ApiKey`**: `organizationId`, `name`, `keyPrefix` (first 12 chars of the raw key, shown in the UI list so an admin can tell keys apart without ever seeing the full value again), `hashedKey` (unique, SHA-256), `lastUsedAt`, `revokedAt`.
- **`WebhookEndpoint`**: `organizationId`, `url`, `secret` (HMAC signing key — unlike an API key, this must remain usable to sign every future delivery, so it's stored in plaintext, not hashed; shown once at creation, "delete and recreate" is the recovery path if lost, no rotate/reveal-again flow in this slice), `eventTypes` (`String[]`, reusing `WorkflowTriggerType`'s vocabulary), `isActive`.
- **`WebhookDelivery`**: append-only log, like `AuditLog`/`WorkflowRun` — `eventType`, `payload`, `statusCode`, `success`, `error`, `deliveredAt`.

Both RLS'd with the standard `tenant_isolation` policy. `ApiKey` additionally carries a second, SELECT-only `api_key_lookup` policy (matched against the row's own `hashedKey`) — the exact same shape as Phase 1's `invite_token_lookup`, needed because public-API auth starts from a bearer key, before any org context exists to scope by.

## 2. API Surface

**Internal (tRPC, for the settings UI):**

| Procedure                            | Permission               | Purpose                        |
| ------------------------------------ | ------------------------ | ------------------------------ |
| `apiKeys.list/create/revoke`         | `platform:view`/`manage` | Manage API keys.               |
| `webhooks.list/create/toggle/delete` | `platform:view`/`manage` | Manage webhook endpoints.      |
| `webhooks.listDeliveries`            | `platform:view`          | Delivery log for one endpoint. |

**Public (REST, `Authorization: Bearer <key>`):**

| Route                  | Methods   | Backs onto                                          |
| ---------------------- | --------- | --------------------------------------------------- |
| `/api/v1/customers`    | GET, POST | `customersService.listCustomers`/`createCustomer`   |
| `/api/v1/appointments` | GET, POST | `appointmentsService.listRange`/`createAppointment` |

Auth + a per-key rate limit (100 req/min, `publicApiRateLimiter`) is one shared gate (`requireApiKey` in `src/server/api-auth.ts`) every route calls first. A key has no user of its own; audit rows the public API produces attribute the key's _creator_ as actor (`ApiKeyAuth.createdByUserId`) rather than threading a nullable actor through every reused service function.

## 3. Webhook Dispatch & Security

- `dispatchWebhooks()` (`src/server/webhooks/dispatch.ts`) is called at the same five trigger points as `runWorkflows`, right alongside it, with the same context object — a webhook and a workflow fire on exactly the same real event.
- Each delivery is HMAC-SHA256-signed over the raw JSON body with the endpoint's own secret, sent as `X-AppointmentOS-Signature: sha256=<hex>` — the same verification pattern this app expects of Stripe's own webhooks to it (`src/app/api/webhooks/stripe/route.ts`), now offered symmetrically to its own integrators.
- **SSRF guard**: a webhook URL is developer-controlled but fires from our servers — `isSafeWebhookUrl()` rejects non-`https://` schemes and localhost/private-IP-range hostnames at creation time (relaxed in dev so the feature is testable against a local receiver). This is a creation-time hostname check, not a full redirect-following/DNS-rebinding-proof guard — a reasonable first line, documented as such, not the last word.
- A delivery failure (unreachable endpoint, non-2xx response) is recorded in `WebhookDelivery` with `success: false` and never thrown — one endpoint's outage can't affect another's delivery or the request that triggered it.

## 4. Testing Plan

Integration tests: API key create/hash/authenticate/revoke round-trip, cross-tenant isolation; webhook URL validation rejects private hosts outside dev, a real signed delivery to a local HTTP receiver (verifies the HMAC signature matches, payload shape, delivery log), an unsubscribed event type doesn't fire, a paused endpoint doesn't fire, an unreachable endpoint records a failed delivery instead of throwing. Live smoke test: create a real API key and webhook through the `/settings/developer` UI, curl the public API with the key, trigger a real domain event and confirm a signed webhook reached a local receiver plus the delivery log shows it.

## 5. Definition of Done

Schema + RLS migration (including the `api_key_lookup` lookup policy), `platform:view`/`platform:manage` permissions (Admin + Owner), webhook dispatch wired into the same five trigger points as Phase 14, public REST API with key auth + rate limiting, `/settings/developer` UI (API Keys + Webhooks tabs, delivery log), integration tests green, live smoke test passed, clean typecheck/lint/build.
