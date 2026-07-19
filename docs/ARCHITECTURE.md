# Architecture

This document is the system-level design for Appointment OS. It governs every phase in
[`docs/roadmap.md`](roadmap.md). Per-phase docs (e.g. `docs/phase-1-foundation.md`) describe
concrete schema/API/UI for a phase; this document describes the rules that don't change between
phases: how tenancy works, how access control works, how we prove the system is secure, and the
conventions that keep 16 phases of features from turning into 16 different codebases.

## 1. Tech Stack & Rationale

| Layer        | Choice                                                                  | Why                                                                                                                                                                                   |
| ------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework    | Next.js 15 (App Router), React 19, TypeScript strict                    | Server components for data-heavy screens (calendars, CRM tables) without a separate BFF; one deployable; huge hiring pool.                                                            |
| API          | tRPC v11                                                                | End-to-end type safety from Prisma → router → React Query without a schema-generation step. Every input is a Zod schema, so validation and types are the same source of truth.        |
| Database     | PostgreSQL 16, Prisma 7                                                 | Relational integrity matters here (appointments can't double-book a chair; commissions must reconcile). Postgres row-level security gives us defense-in-depth multi-tenancy for free. |
| Auth         | Auth.js v5 + `@auth/prisma-adapter`, database sessions                  | Database sessions (not stateless JWT) so a revoked session or a role change takes effect immediately — required for RBAC to mean anything.                                            |
| UI           | Tailwind CSS v4 + shadcn/ui (owned components, not a black-box library) | We own the component source, so accessibility and the visual language below are ours to control, not a dependency's.                                                                  |
| Client state | Zustand (local/UI state), TanStack Query via tRPC (server cache)        | Two different jobs — UI state (calendar view mode, open panels) vs. server cache — kept in two tools that are each excellent at one thing instead of one tool stretched over both.    |
| Validation   | Zod v4                                                                  | Shared between client forms and server procedures — one schema, not two.                                                                                                              |
| Testing      | Vitest + Testing Library, Playwright                                    | Vitest for unit/integration (fast, same Vite pipeline as the app), Playwright for the flows that must actually work in a browser (booking wizard, calendar drag-drop).                |

## 2. Multi-Tenancy Model

**Shared database, row-level isolation**, not database-per-tenant or schema-per-tenant. At the
scale this product operates at (thousands of small businesses, not a handful of enterprise
tenants each needing physical isolation), shared-database is the right default: cheaper to run
migrations against, cheaper to query across tenants for internal ops/billing, and it's the model
every comparable product (Fresha, Booksy, Vagaro) uses. We keep the door open to moving a
specific large tenant to physical isolation later — the app-layer scoping described below doesn't
change if that happens.

**Tenant root**: `Organization`. An Organization _is_ the business (a salon, a spa, a multi-branch
chain) — not a separate "Business" entity wrapping it. Phase 2 adds `Location` as a child of
`Organization` for multi-branch businesses; Phase 1 does not need Location to exist for the
tenancy model to work.

**Enforcement, two layers**:

1. **Application layer (primary)**. Every tenant-scoped Prisma model carries a non-nullable
   `organizationId`. A tRPC middleware (`orgProcedure`, see §8) resolves the caller's active
   organization from their session and injects `organizationId` into every query and mutation via
   a Prisma Client Extension — application code never manually writes `where: { organizationId }`
   and therefore can never forget to. A query that omits the extension (e.g. a raw query) is a
   code review red flag, not a silent leak, because the extension is the only sanctioned way to
   reach the database from a router.
2. **Database layer (defense-in-depth)**. Postgres Row-Level Security policies on every
   tenant-scoped table, keyed off a session-local `app.current_org_id` GUC set at the start of
   each request's transaction. If the application-layer scoping ever has a bug, RLS is the second
   independent mechanism that stops a cross-tenant read or write at the database itself. This is
   the same "belt and suspenders" pattern SOC 2 auditors expect to see for multi-tenant systems.

A user can belong to more than one Organization (a freelance stylist working two salons; an owner
with two locations run as separate Organizations before they're merged into Locations under one).
Membership is therefore its own table (`OrganizationMember`), not a foreign key on `User` — see
the Phase 1 doc for the full shape.

## 3. Identity & Access

### Authentication

- Credentials (email + password, bcrypt cost 12) and OAuth (Google to start) via Auth.js v5.
- **Database sessions**, not JWT — a session row is deleted on logout, password change, or admin
  "sign this user out everywhere," and that takes effect on the next request, not on token expiry.
- Email verification required before an account can access anything beyond onboarding.
- Password reset via a single-use, time-boxed, signed token — never a "security question."
- TOTP-based MFA is part of the Phase 1 data model (`User.mfaSecret`, `MfaMethod`) even though the
  enrollment UI ships as part of the Settings surface in Phase 1 rather than being deferred — an
  auth system that can't do MFA from day one becomes an expensive migration later.
- Failed-login lockout: exponential backoff per account after 5 failures, logged as a security
  audit event.

### Authorization: RBAC, not role-name string checks

Two independent scopes, never conflated:

- **Platform scope** — internal Appointment OS staff (support, ops). A tiny, separate `isPlatformAdmin`
  boolean plus platform-level audit logging. This is not exposed to tenants and has its own
  break-glass access logging.
- **Organization scope** — everything a business owner/staff member does. This is **permission-based**,
  not role-name-based: code never checks `if (role === "OWNER")`. It checks
  `can(member, "staff:invite")`. Roles are just named bundles of permissions:
  - `Role` (seeded defaults: Owner, Admin, Manager, Staff — plus organizations can define custom
    roles from Phase 3 onward) has many `Permission`s via `RolePermission`.
  - `OrganizationMember` has one `Role` within that organization (extendable to multiple roles
    later without a schema change, since it's already a join model).
  - The permission registry (`staff:invite`, `billing:manage`, `appointments:cancel:any`, …) is
    defined once in code as a typed const enum, so `can()` calls are typo-proof and every
    permission string that exists is discoverable by autocomplete. New phases add to this
    registry; they never invent ad-hoc checks.
  - `Owner` is a protected role: exactly one per Organization, cannot be deleted, cannot be
    demoted by anyone except by transferring ownership explicitly (a distinct, audited action).

This is what lets Phase 3's "custom staff roles" and Phase 16's "white-label / marketplace" ship
without touching the authorization model — they consume the same `Permission` registry and `can()`
call that Phase 1 establishes.

## 4. Security Posture

- **Transport**: HTTPS enforced everywhere (HSTS); cookies `Secure`, `HttpOnly`, `SameSite=Lax`.
- **Input validation**: every tRPC procedure's input is a Zod schema — no procedure accepts
  `unknown`/`any`. Validation happens before any handler code runs.
- **SQL injection**: Prisma parameterizes all generated queries; raw SQL (used only for RLS setup
  and full-text search) is confined to reviewed, parameterized query builders — never string
  interpolation of request data.
- **Secrets**: never committed (`.env` is gitignored; `.env.example` documents every variable with
  no real values). Production secrets live in the hosting platform's secret manager, injected as
  env vars at deploy time.
- **Rate limiting**: a `RateLimiter` interface with an in-memory sliding-window implementation for
  single-instance/dev, behind the same interface a Redis-backed implementation will satisfy once
  the app runs on more than one instance — auth endpoints (`login`, `register`, `forgot-password`)
  are limited from Phase 1, not added later as an incident response.
- **Audit logs are append-only.** The `AuditLog` table has a Postgres trigger that rejects `UPDATE`
  and `DELETE` outright — not just an app-level convention, enforced at the database. Every
  mutating action that changes state a business or its customers care about (who was invited,
  whose role changed, who cancelled what, who issued a refund) writes one row: actor, IP, user
  agent, entity, before/after diff, timestamp. This is both a security control and, later, a
  product feature (Phase 3+ "who did what" views).
- **File uploads**: validated by content-sniffed MIME type (not just the client-supplied
  extension) and size limit before ever reaching storage; served from a storage domain separate
  from the app domain so an uploaded file can never execute in the app's origin.
- **Dependency hygiene**: `npm audit` reviewed on every dependency change; advisories that require
  a breaking downgrade to fix are documented as accepted risk with the reasoning. Currently
  accepted (re-verify on every `npm audit` run — an advisory that moves into a reachable runtime
  path stops being acceptable):
  - **`@hono/node-server` (GHSA-92pp-h63x-v22m, moderate)** — pulled in transitively via
    `prisma`'s `@prisma/dev` (the `prisma dev` local-Postgres CLI tool). Dev-CLI-only; never
    imported by application runtime code. Fixing requires downgrading `prisma` to 6.x.
  - **`postcss` (GHSA-qx2v-qp2m-jg93, moderate)** — Next.js 15.5.20 bundles its own pinned
    `postcss@8.4.31` internally (`node_modules/next/node_modules/postcss`) for its build-time CSS
    pipeline, upstream of our control until Next.js updates it. The advisory is a stringify-output
    XSS relevant to processing _untrusted_ CSS input; this app's CSS is entirely developer-authored
    and Tailwind-generated, never user-supplied. Fixing requires downgrading Next.js to 9.x.

## 5. Compliance Posture

We build to be **SOC 2 / GDPR-ready architecture** from day one — audit trails, encryption in
transit, least-privilege access, and data-subject rights are designed in now because retrofitting
them later means a schema migration touching every table. We do not claim certification; SOC 2 is
an external audit outcome, not a code property. What the architecture guarantees:

- **Right to erasure**: every tenant-scoped table participates in a documented deletion cascade.
  Deletion is soft (`deletedAt`) for operational recovery (30-day window), then a scheduled job
  hard-deletes and the hard-delete itself is an audited action.
- **Data export**: an org owner can request a full export of their organization's data — the same
  serialization used for a GDPR Subject Access Request.
- **Data minimization**: sensitive fields called out explicitly in the Phase 5 CRM design (medical
  info, allergies) get column-level encryption, not "we'll add it later" — that decision belongs
  in this document because it constrains the schema from the moment those tables exist.
- **Consent tracking**: marketing communication consent (Phase 10) and service consent forms
  (Phase 5) are first-class rows with a timestamp and the exact text the customer agreed to, never
  a boolean flag with no provenance.

## 6. Data Model Conventions

- **Primary keys**: UUIDv7 everywhere (time-sortable, globally unique, doesn't leak sequential
  enumeration the way a serial int does). Generated in application code (`uuidv7()`), stored as
  Postgres `uuid`.
- **Every table** carries `createdAt`, `updatedAt`, and (where deletion is meaningful to the
  business, which is most tenant-owned data) `deletedAt` — no hard deletes on business data
  outside the retention job described in §5.
- **Every tenant-scoped table** carries `organizationId`, indexed, and is registered with the RLS
  policy set (§2) — adding a table without registering it is a design-doc-review item, not
  something a migration can silently skip.
- **Money** is stored as integer minor units (paise/cents), never `float`.
- **No enums-as-strings scattered across the codebase** — Prisma enums or a typed const registry
  (permissions, event names) are the single source of truth; a raw string literal for a status or
  permission name anywhere outside that registry is a lint-flagged smell.

## 7. API Layer Conventions

tRPC routers are organized per feature module (§10), composed into one root router. Procedure
builders, from least to most restrictive:

- `publicProcedure` — no session required (login, register, public booking pages in later phases).
- `protectedProcedure` — valid session required; exposes `ctx.user`.
- `orgProcedure` — valid session **and** an active organization membership required; exposes
  `ctx.organization` and the RLS-scoped `ctx.db` described in §2. This is what most procedures use.
- `permissionProcedure(permission)` — wraps `orgProcedure` and additionally asserts
  `can(ctx.member, permission)`, returning a typed `FORBIDDEN` error if it fails.

Every mutation that changes auditable state calls a single `audit.record(...)` helper as part of
the same transaction as the write — not a best-effort side effect after the response is sent —
so an audit row and its mutation either both commit or both roll back.

Errors are typed `TRPCError` with a fixed, documented code set (`UNAUTHORIZED`, `FORBIDDEN`,
`NOT_FOUND`, `CONFLICT`, `BAD_REQUEST`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`) — UI code
switches on the code, never on the error message string.

## 8. Domain Events

State changes that other parts of the system (or other phases) need to react to are published as
named domain events (`organization.created`, `member.invited`, `member.role_changed`,
`subscription.past_due`, …) through an `EventBus` interface. Phase 1 ships an in-process
implementation (an event is published and handled synchronously within the same request/worker) —
correct today, and because it's an interface rather than a direct function call scattered through
routers, swapping in a real queue (Phase 10+ marketing automation, Phase 14 workflow engine) later
changes one adapter, not every call site.

Every domain event is, by construction, also an audit log candidate — the audit `record()` helper
and the event bus share the same event-name registry so "what happened" and "what got logged" can
never drift apart.

## 9. Notifications Framework

`Notification` (in-app) is the Phase 1 primitive; delivery channels are adapters behind a
`NotificationChannel` interface (`in-app` implemented now, `email` implemented now via a real
transactional email provider, `sms`/`whatsapp`/`push` registered as the interface but implemented
in Phase 10/13/15 when those phases need them). `NotificationPreference` per user per event
category controls which channels fire — a user can mute in-app pings for events they still want
by email. No notification-sending code calls a provider SDK directly; it goes through the
channel interface so tests can assert "an email notification was queued" without a live API key.

## 10. File Storage & Search

- **Storage**: an `StorageProvider` interface with an S3-compatible adapter (works identically
  against AWS S3 in production and MinIO in local dev via docker-compose — real S3 API, no mock).
  Files are served via signed, time-limited URLs from a storage subdomain, never proxied through
  the app server.
- **Search**: Postgres full-text search (`tsvector` + GIN index) for Phase 1's scope (searching
  organization members, settings). This is intentionally not Elasticsearch/Algolia yet — that's
  premature for the data volume at this phase. It's behind a `SearchProvider` interface so the
  CRM-scale search needs of Phase 5+ can swap the implementation without changing call sites.

## 11. Feature Flags & Entitlements

Two distinct concepts, one table each, never merged:

- **Entitlements** — derived from `Subscription.plan` (e.g. "Growth plan includes AI Receptionist").
  Not a flag a human toggles; it's a consequence of what the org is paying for.
- **Feature flags** — operational toggles for gradual rollout / kill-switches, independent of
  billing (`FeatureFlag` + `OrganizationFeatureOverride`). A flag can be on for 5% of orgs during
  a rollout regardless of their plan.

Both are checked through one `hasFeature(org, feature)` call so UI code never cares which of the
two reasons is why a feature is or isn't available.

## 12. Folder Structure

```
src/
  app/                        Next.js routes — thin route handlers/pages that call into features.
                               No business logic lives here.
  features/
    auth/
      components/             Feature-owned UI (login form, MFA enrollment, ...)
      server/
        auth.config.ts        Auth.js configuration
        router.ts             tRPC router for this feature
        service.ts            Business logic, called by the router (testable without HTTP)
      schemas/                Zod schemas shared by client forms and server procedures
    organizations/
    members/                  OrganizationMember + RBAC
    roles-permissions/
    subscriptions/
    feature-flags/
    audit-logs/
    notifications/
    files/
    search/
    settings/
  server/
    api/
      root.ts                 Root tRPC router (composes every feature router)
      trpc.ts                 Procedure builders (§7), context creation
    db/
      client.ts                Prisma client singleton + the org-scoping extension
      rls.ts                   Helpers for setting the session-local org GUC
    events/
      bus.ts                   EventBus interface + in-process implementation
    email/                     EmailProvider interface + concrete provider adapter
    storage/                   StorageProvider interface + S3-compatible adapter
  components/
    ui/                        shadcn/ui primitives — generic, no feature knowledge
    layout/                    App shell: nav, sidebar, org switcher
  lib/                         Cross-cutting utilities with no feature ownership (date/currency
                               formatting, the `can()` permission check, rate limiter)
  hooks/                       Cross-cutting React hooks
docs/                          This file, roadmap.md, per-phase design docs
prisma/                        schema.prisma, migrations/, seed.ts
e2e/                           Playwright specs, organized by feature to mirror src/features
```

A feature module may import from `server/`, `components/ui/`, and `lib/` — never directly from
another feature's internals. Cross-feature communication goes through a router call (client side)
or a service function explicitly exported for that purpose (server side) or a domain event (§8),
never a reach into `features/other-feature/server/service.ts` from outside it.

## 13. UI Design Language

The brief was minimalism that's still distinctive — not another black-and-white SaaS template.
Concrete rules, not vibes:

- **Neutral foundation, one accent used with intent.** The base is the near-monochrome scale
  already in `globals.css` (shadcn `nova` on a `neutral` base) — white/near-black surfaces, gray
  text hierarchy, no decorative color anywhere structural (borders, backgrounds, chrome). Against
  that quiet foundation, one accent color carries all meaning: primary actions, active states,
  focus rings, brand marks. Because it's the _only_ color in the interface, it reads as
  confident and immediately recognizable rather than "yet another SaaS gradient."
- **The accent is a deep emerald** (`oklch(0.45 0.13 155)` light-mode primary, adjusted for
  dark-mode contrast), not the blue/purple every dev-tool and the bright lime every booking
  competitor (Fresha) already uses. Emerald reads as calm, premium, and organic — appropriate for
  an industry that's about beauty and wellness, not fintech — while still being fully distinct
  from the neutral scale so it's unmistakable when it appears.
- **Typography carries hierarchy, not boxes.** Prefer size/weight/color contrast over borders,
  shadows, or background fills to separate content. A card gets a border because it's a discrete
  object (an appointment, a customer record), not because every container needs one.
- **Radius is restrained and consistent**: the token scale already defined in `globals.css`
  (`--radius-sm` through `--radius-4xl`, derived from one base) — never a one-off radius value in
  a component.
- **Motion is purposeful, not decorative**: 150–200ms ease-out for state changes (open/close,
  hover), no bouncing/spring effects on functional UI (this is a tool professionals use dozens of
  times a day — motion should feel instant, not entertaining).
- **Dark mode is a first-class target, not an afterthought** — every screen is designed against
  both token sets before it's considered done (already wired via `.dark` in `globals.css`).
- **Density is a deliberate choice per surface**: the calendar (Phase 7) and POS (Phase 8) are
  information-dense professional tools and should feel like it; marketing/settings surfaces get
  more whitespace. Density is not "we ran out of time to design it," it's chosen per screen.

This section is the contract; `src/app/globals.css` is the implementation. Any new color,
radius, or shadow introduced in a component review that isn't a token from this system is a
findings item, the same as an accessibility or type-safety violation.

## 14. Accessibility & Responsive Conventions

- Every interactive element is reachable and operable by keyboard; focus states use the accent
  ring token, never removed via `outline: none` without a replacement.
- Every form control has a programmatically associated label (shadcn `Label` + `htmlFor`, or
  `aria-label` where a visible label would be redundant) — never a placeholder used as a label.
- Color is never the only signal (status uses icon + text + color, not color alone) — required for
  the colorblind users of every persona in the roadmap's business list.
- Mobile-first: every layout is designed at a 375px viewport first, then enhanced upward — not
  designed at desktop width and "made responsive" after.
- Every data table has a virtualized/paginated variant ready before the phase that needs it ships
  real volume (Phase 5 CRM, Phase 7 calendar) — designed in the relevant phase doc, not bolted on
  after a performance complaint.

## 15. Testing Strategy

- **Unit/integration** (Vitest + Testing Library): every `service.ts` (business logic) is tested
  without HTTP; every tRPC router has integration tests that exercise the real Prisma client
  against a test database (not mocked) — RBAC and multi-tenancy bugs live exactly at the boundary
  mocking would hide.
- **E2E** (Playwright): one spec per critical user journey per phase (login, invite a staff
  member, book an appointment, close a POS sale, …) — not every screen, the journeys the business
  actually depends on.
- **RLS is tested directly**: a test that authenticates as Organization A and asserts it cannot
  read/write Organization B's rows even via a raw query, run as its own suite so a change to the
  Prisma extension or the RLS policies can't silently regress without a red test.

## 16. Observability & Error Handling

- Structured JSON logging (not `console.log` string concatenation) with a request id that ties a
  log line back to the tRPC call, the organization, and the acting user.
- A single centralized error boundary at the tRPC layer maps unexpected exceptions to
  `INTERNAL_SERVER_ERROR` for the client while logging the full error server-side — internals
  (stack traces, SQL) never reach the client response.
- Every background job (event handlers, scheduled retention deletes) records its own start/finish/
  failure, because a silently-failing cron job is how "GDPR erasure" quietly stops happening.

## 17. Deferred by Design

Explicitly not built yet, and why — so it's a decision, not an oversight:

- **Database-per-tenant / schema-per-tenant**: not needed until a specific tenant's compliance
  requirement demands physical isolation; the RLS layer means this is an infrastructure change,
  not an application rewrite, when that day comes.
- **A real message queue** (BullMQ/SQS/etc.) behind `EventBus`: the in-process adapter is correct
  for Phase 1–9's synchronous workloads; Phase 10 (marketing campaigns at scale) and Phase 14
  (workflow engine) are the actual triggers for adding one.
- **A dedicated search service**: Postgres full-text search covers Phase 1–4; Phase 5's CRM scale
  is the trigger to evaluate a dedicated service behind the existing `SearchProvider` interface.
- **A third-party feature-flag SaaS** (LaunchDarkly etc.): the DB-backed table in §11 is
  sufficient until flag volume or targeting complexity outgrows it — swappable later because it's
  already behind `hasFeature()`.
