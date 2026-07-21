# Developer Guide

A practical map of this repository: what's where, why each piece of the stack was chosen, and
what you need to configure to run the whole thing for real (not just the parts that degrade
gracefully without credentials).

This complements, not replaces, the other docs:

- **[`ARCHITECTURE.md`](ARCHITECTURE.md)** — the _rules_ that don't change between phases
  (multi-tenancy, RBAC, security posture, conventions). Read that for _why the system is shaped
  this way_.
- **[`roadmap.md`](roadmap.md)** + **`phase-N-*.md`** — the _product_ scope and design for each of
  the 16 build phases.
- **[`PRODUCT.md`](../PRODUCT.md)** / **[`DESIGN.md`](../DESIGN.md)** — product register and visual
  design system, used by the `/impeccable` design skill.
- **This file** — the _practical, current-state_ map: what's actually in the tree today, how to
  find your way around it, and what to set up on your machine.

---

## 1. Repository layout

```
appointment-os/
├── src/
│   ├── app/                    Next.js App Router — routes only, no business logic
│   │   ├── (auth)/             Public auth pages: login, register, forgot/reset password, verify-email
│   │   ├── (app)/              Everything behind a session + org membership (the actual product UI)
│   │   ├── api/
│   │   │   ├── trpc/[trpc]/    The single tRPC HTTP handler — every internal procedure goes through this
│   │   │   ├── v1/             Public REST API (Bearer API-key auth) — customers, appointments
│   │   │   ├── webhooks/stripe/  Inbound webhook from Stripe (billing events)
│   │   │   └── auth/[...nextauth]/  Auth.js's own route handler (OAuth callbacks, session cookie)
│   │   ├── invite/[token]/     Accept-org-invite flow (works before the user has an org)
│   │   ├── onboarding/         First-run flow after signup (create org, or accept a pending invite)
│   │   ├── manifest.ts         PWA manifest (Next.js file convention → /manifest.webmanifest)
│   │   ├── layout.tsx          Root HTML shell, fonts, CSP nonce plumbing, service-worker registration
│   │   └── providers.tsx       React Query / tRPC / theme providers
│   │
│   ├── features/               47 feature modules — see §2, this is where almost all real code lives
│   │
│   ├── server/                 Cross-feature server infrastructure (not itself a "feature")
│   │   ├── api/
│   │   │   ├── root.ts         Composes all 53 feature routers into one `appRouter`
│   │   │   ├── trpc.ts         Procedure builders: public / protected / org / permission (§7 in ARCHITECTURE.md)
│   │   │   └── caller.ts       Server-side direct caller (for server components / route handlers)
│   │   ├── auth/                Auth.js config + session helpers
│   │   ├── db/
│   │   │   ├── client.ts        Prisma client singleton (restricted app-role connection)
│   │   │   ├── tenant-scope.ts  The Prisma Client Extension that injects organizationId everywhere
│   │   │   └── org-context.ts   `withOrgContext`/`withPlatformAdminContext`/lookup-context helpers
│   │   ├── email/               EmailProvider interface — Resend (real) / console (dev fallback)
│   │   ├── messaging/           MessageProvider interface — console-only today (no SMS/WhatsApp creds)
│   │   ├── push/                PushProvider interface — real Web Push (VAPID) / console fallback
│   │   ├── ai/                  AiProvider interface — real Anthropic / "not configured" fallback
│   │   ├── automation/run.ts    The workflow-trigger execution engine (Phase 14)
│   │   ├── webhooks/dispatch.ts Outbound webhook delivery (Phase 16) — signs + POSTs + logs
│   │   ├── billing/             Stripe client + webhook-event handler
│   │   ├── storage/              S3-compatible file storage adapter
│   │   ├── events/bus.ts        In-process domain-event bus
│   │   ├── notify.ts            The in-app + email + push notification dispatch helper
│   │   ├── audit.ts             `recordAudit()` — the one sanctioned way to write an AuditLog row
│   │   └── api-auth.ts          Public API (§`api/v1`) bearer-key authentication + rate limiting
│   │
│   ├── components/
│   │   ├── ui/                  shadcn/ui primitives (26 components) — generic, no feature knowledge
│   │   ├── layout/               App shell: sidebar nav, org switcher, notification bell, page header
│   │   ├── files/                File upload widget (talks directly to signed S3 URLs)
│   │   └── pwa/                  Service-worker registration component
│   │
│   ├── lib/                     Cross-cutting utilities with no feature ownership
│   │   ├── permissions.ts        The permission registry + `can()` + default role→permission matrix
│   │   ├── features.ts           Feature-flag/entitlement keys
│   │   ├── crypto.ts             Token hashing, AES-256-GCM encrypt/decrypt (PII, MFA secrets)
│   │   ├── rate-limit.ts         `InMemoryRateLimiter` + the named limiter instances
│   │   ├── zod-helpers.ts        Shared Zod fragments (dates, etc.)
│   │   └── trpc/                 Client-side tRPC setup (client.tsx, query-client.ts, error.ts)
│   │
│   ├── generated/prisma/        Prisma Client output (generated — do not hand-edit; see §5)
│   └── middleware.ts             Nonce-based CSP header, applied to every non-static request
│
├── prisma/
│   ├── schema.prisma             The single source of truth for the data model (2,200+ lines, 16 phases)
│   ├── seed.ts                   Seeds permissions, plans, feature flags (idempotent, safe to re-run)
│   └── migrations/                20 migrations, one per schema change — never hand-edit an applied one
│
├── docs/                          Architecture, roadmap, per-phase design docs, this file
├── docker/postgres-init/          SQL run once when the Postgres container is first created (app role)
├── docker-compose.yml             Local Postgres + MinIO (S3-compatible storage)
├── e2e/                            Playwright end-to-end specs
├── public/                         Static assets: manifest icon, service worker, offline fallback page
├── .env.example                    Every environment variable, documented, no real values
└── CLAUDE.md                       Instructions for AI coding assistants working in this repo
```

### The feature module pattern

Every one of the 47 directories under `src/features/` follows the same shape (not every file exists
in every module — a read-only feature like `analytics` has no `schemas.ts` mutations, for instance):

```
features/<name>/
  schemas.ts                 Zod input schemas — shared by the router (server validation)
                              and any client form that submits to it
  server/
    router.ts                 tRPC router: thin — auth/permission check, calls service.ts, returns
    service.ts                 The actual business logic — takes a scoped Prisma client + primitives,
                                returns data. No tRPC/HTTP knowledge. This is what integration tests call.
    __tests__/
      service.integration.test.ts   Real Postgres, real RLS, no mocks — see §4
```

**UI is not inside `features/`.** It lives in `src/app/(app)/<name>/page.tsx` (and sibling files —
dialogs, tabs — next to it), colocated with the route. A feature module is server-only; if you're
looking for a form or a table, go to `src/app/(app)/`, not `src/features/`.

---

## 2. How to navigate the project

**"I want to understand how X works end-to-end"** — trace one request:

1. `src/app/(app)/<feature>/page.tsx` — the UI calls `api.<router>.<procedure>.useQuery/useMutation()`
2. `src/server/api/root.ts` — confirms which feature router that procedure lives on
3. `src/features/<feature>/server/router.ts` — the procedure: which permission it requires, what
   schema validates its input, which service function it calls
4. `src/features/<feature>/server/service.ts` — the actual logic, DB calls, side effects
   (`recordAudit`, `runWorkflows`, `dispatchWebhooks`, `notifyOrgMember` — the cross-cutting hooks
   most mutations call)

**"I want to find every place a permission is checked or granted"** → `src/lib/permissions.ts`.
One file: the `PERMISSIONS` registry (what exists), `DEFAULT_ROLE_PERMISSIONS` (what Owner/Admin/
Manager/Staff get by default), `can()` (the only sanctioned check). Every `permissionProcedure("x:y")`
call site references a key from here.

**"I want to see the whole data model"** → `prisma/schema.prisma`. It's long (2,200+ lines) but
flat — search for `model <Name>` or `enum <Name>`. Comments inline explain non-obvious decisions
(FK `onDelete` choices, why a field is `Json`, etc.).

**"I want to know what happens when [domain event] fires"** — two independent systems key off the
same five events (`APPOINTMENT_CANCELLED`, `APPOINTMENT_COMPLETED`, `CUSTOMER_CREATED`,
`ORDER_COMPLETED`, `LOW_STOCK`):

- `src/server/automation/run.ts` → user-configured workflows (Phase 14, `/automation` UI)
- `src/server/webhooks/dispatch.ts` → outbound webhooks to third parties (Phase 16, `/settings/developer`)

Both are called from the same five call sites: `appointments/server/service.ts` (cancel/complete),
`customers/server/service.ts` (create), `orders/server/service.ts` (checkout), `inventory/server/service.ts`
(stock adjustment).

**"I want to run/modify a test"** → tests live next to the code they test, in `__tests__/`
directories, as `*.integration.test.ts` (real DB) or `*.test.ts` (pure logic, no DB — e.g.
`availability.test.ts`, `lockout.test.ts`). See §4 for how to run them.

**"I want to add a new feature module"** → copy the shape in §1's "feature module pattern", add its
router to `src/server/api/root.ts`, add any new permissions to `src/lib/permissions.ts` and re-run
`npm run db:seed`, add a nav entry to `src/components/layout/nav-items.ts` if it needs one.

**"I want to change the DB schema"** → edit `prisma/schema.prisma`, then
`npm run db:migrate -- --name descriptive_name`. If the new model is tenant-scoped (has an
`organizationId`), add it to `TENANT_SCOPED_MODELS` in `src/server/db/tenant-scope.ts` **and** add
its RLS policy in the generated migration SQL (copy the `appos_tenant_isolation()` block from any
recent migration, e.g. `prisma/migrations/20260719170340_add_phase16_platform/`).

---

## 3. What's used, and why

| Layer               | Choice                                                            | Why                                                                                                       |
| ------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Framework           | Next.js 15 (App Router), React 19, TypeScript strict              | Server components for data-heavy screens without a separate backend; one deployable.                      |
| API                 | tRPC v11                                                          | End-to-end type safety from Prisma → router → React Query, no codegen step. Every input is Zod.           |
| Database            | PostgreSQL 16, Prisma 7 (`@prisma/adapter-pg`)                    | Relational integrity (no double-booked chairs) + native Row-Level Security for tenant isolation.          |
| Auth                | Auth.js v5 + `@auth/prisma-adapter`, database sessions            | A revoked session or role change takes effect on the next request, not at JWT expiry.                     |
| UI primitives       | Tailwind CSS v4 + `@base-ui/react` (via shadcn)                   | Component _source_ is owned in `src/components/ui/`, not a black-box dependency.                          |
| Forms               | `react-hook-form` + `@hookform/resolvers` + Zod                   | One schema drives both client validation and server validation.                                           |
| Client state        | Zustand (local UI state) + TanStack Query via tRPC (server cache) | Two different jobs kept in two tools each excellent at one, not one tool stretched over both.             |
| Testing             | Vitest + Testing Library (unit/integration), Playwright (e2e)     | Vitest integration tests hit a **real** Postgres with RLS — see §4, no mocked DB layer anywhere.          |
| Password hashing    | `bcryptjs` (cost 12)                                              | Standard, no native-binding install friction.                                                             |
| MFA                 | `otpauth` + `qrcode`                                              | TOTP generation/verification + QR enrollment, no external MFA SaaS dependency.                            |
| Password strength   | `zxcvbn`                                                          | Real entropy estimation at signup, not a regex length check.                                              |
| Payments            | `stripe`                                                          | Subscription billing (Phase 1) — checkout, portal, webhook-driven plan sync.                              |
| Email               | `resend` (real provider) with a console-logging fallback          | See `src/server/email/` — same interface either way, so no code branches on whether it's configured.      |
| Object storage      | `@aws-sdk/client-s3` + presigner                                  | Talks to real AWS S3 in prod and MinIO in dev through the _same_ client — no storage mock.                |
| AI                  | `@anthropic-ai/sdk`                                               | Business insights, customer summaries, campaign drafts, reply suggestions (Phase 12) — see §5's PII note. |
| Push notifications  | `web-push` (VAPID)                                                | Self-hosted, free, real Web Push — no third-party push service account needed (Phase 15).                 |
| File-type detection | `file-type`                                                       | Content-sniffs uploads (not just trusting the client-supplied extension) before they reach storage.       |

Every "real provider / console fallback" pair above shares one interface (`EmailProvider`,
`PushProvider`, `AiProvider`, `MessageProvider`) — the app never special-cases "is this configured?"
in calling code; an unconfigured provider just logs to the console or returns a clear "not
configured" error instead of crashing or silently pretending to succeed.

---

## 4. Running things

```bash
nvm use                       # Node 22 — see .nvmrc
npm install
docker compose up -d          # Postgres (5433) + MinIO (9000/9001)
cp .env.example .env          # then fill in what you need — see §5
npm run db:migrate            # applies prisma/schema.prisma
npm run db:seed               # seeds permissions/plans/feature-flags (idempotent, re-run anytime)
npm run dev                   # http://localhost:3000
```

| Command                           | What it does                                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------------- |
| `npm run dev` / `build` / `start` | Dev server / production build / production server                                             |
| `npm run typecheck`               | `tsc --noEmit` — run this before anything else when debugging a type error                    |
| `npm run lint`                    | ESLint                                                                                        |
| `npm run format`                  | Prettier, writes                                                                              |
| `npm run test`                    | Vitest — **hits the real dev Postgres**, not an in-memory mock. Needs `docker compose up -d`. |
| `npm run test:e2e`                | Playwright — needs the dev server running                                                     |
| `npm run db:migrate`              | Create + apply a new migration from schema changes                                            |
| `npm run db:studio`               | Prisma Studio — browse the DB visually                                                        |
| `npm run db:seed`                 | Re-run the seed script (permissions grow over time; re-run after adding one)                  |

---

## 5. What to set up and configure now

`.env.example` documents every variable. Grouped by how urgent each one is:

### Required to run at all

| Variable                                    | Where it comes from                                                                                                                                                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL` / `APP_DATABASE_URL`         | Already correct for the bundled `docker-compose.yml` — no action needed for local dev.                                                                                                                                      |
| `AUTH_SECRET`                               | Generate with `npx auth secret`. **Nothing works without this.**                                                                                                                                                            |
| `MFA_ENCRYPTION_KEY` / `PII_ENCRYPTION_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` — run it twice, two different keys. Required before any customer or MFA data can be written (encryption is not optional at the schema level). |

### Optional — the app degrades gracefully without these, but the feature is fake/inert until set

| Variable                                                           | Unlocks                                 | Cost to get one                                                                                                                                          |
| ------------------------------------------------------------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `STRIPE_PRICE_IDS` | Real subscription billing               | Free Stripe test-mode account                                                                                                                            |
| `ANTHROPIC_API_KEY`                                                | AI insights/summaries/drafts (Phase 12) | Anthropic Console API key (paid usage)                                                                                                                   |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`                           | Real browser push delivery              | **Free, self-generated**: `npx web-push generate-vapid-keys` — no account needed                                                                         |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`                            | "Sign in with Google"                   | Google Cloud OAuth client (free)                                                                                                                         |
| `STORAGE_*`                                                        | File uploads                            | Already points at the bundled MinIO container for local dev — only change for a real deploy (swap to real S3/R2 credentials, client code doesn't change) |

### Gap found while writing this doc — not yet in `.env.example`

`src/server/email/index.ts` reads three variables that **aren't documented anywhere**:

- `RESEND_API_KEY` — without it, every email (verification, invites, receipts, campaigns, ...)
  just logs to the console instead of sending. Get a free key at resend.com.
- `EMAIL_FROM` — defaults to `Appointment OS <onboarding@resend.dev>` if unset; fine for testing,
  needs a verified sending domain for anything real.
- `EMAIL_TEST_CAPTURE_FILE` — dev/test-only escape hatch that writes emails to a file instead of
  sending or console-logging (used by the e2e suite to assert on email content).

If you want real email to actually send, add these three to your `.env` — they're read but were
never added to `.env.example`, so they're easy to miss.

### Never gets a real provider (by design, not by omission)

`MessageProvider` (SMS/WhatsApp) has no real implementation and no env var — it's console-only
today (see `src/server/messaging/index.ts`). Wiring a real Twilio/WhatsApp Business account was
explicitly scoped out (needs a paid account this environment can't provision) — the interface
exists so a real provider is a drop-in later, not a rewrite.

### Housekeeping worth doing before you get much further

- **`src/lib/permissions.ts.tmp.19799.732b6f1dc1df`** — a stray temp file sitting in the repo
  (looks like an interrupted editor write that got committed). Safe to delete; nothing imports it.
- **`docs/ARCHITECTURE.md` §12 ("Folder Structure")** is Phase-1-era and now inaccurate — it shows
  a handful of early features and a `features/<x>/components/` subfolder that was never actually
  used (UI lives under `src/app/(app)/`, not inside the feature module — see §1 above). This doc
  is the current, accurate replacement for that section; worth a note or a link from there if you
  want the two to stay in sync going forward.
