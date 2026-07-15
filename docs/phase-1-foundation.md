# Phase 1: Foundation

Scope per [`docs/roadmap.md`](roadmap.md): Authentication, Organizations, Multi-tenancy,
Subscription, Billing, User Management, Roles, Permissions, Feature Flags, Audit Logs,
Notifications Framework, File Upload, Search, Settings. Governed by
[`docs/ARCHITECTURE.md`](ARCHITECTURE.md) — this doc does not re-argue tenancy or RBAC design,
it applies them concretely.

**Non-goals for Phase 1** (explicitly deferred, not oversights): Locations/rooms/chairs (Phase 2),
staff scheduling/payroll (Phase 3), anything appointment-related (Phase 6). Phase 1 is the
account/org/access/money-plumbing layer every later phase builds on.

## 1. Data Model

### Identity

```prisma
model User {
  id                String    @id @default(uuid())
  email             String    @unique @db.Citext
  pendingEmail      String?   @db.Citext          // set during an email-change request
  emailVerifiedAt   DateTime?
  passwordHash      String?                       // null for OAuth-only accounts
  name              String
  imageUrl          String?
  phone             String?
  isPlatformAdmin   Boolean   @default(false)      // internal ops only, never tenant-facing
  status            UserStatus @default(ACTIVE)
  mfaEnabled        Boolean   @default(false)
  failedLoginCount  Int       @default(0)
  lockedUntil       DateTime?
  lastLoginAt       DateTime?
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  deletedAt         DateTime?

  accounts          Account[]
  sessions          Session[]
  memberships       OrganizationMember[]
  mfaMethods        MfaMethod[]
}

enum UserStatus { ACTIVE SUSPENDED }

model MfaMethod {
  id              String   @id @default(uuid())
  userId          String
  type            MfaType  @default(TOTP)
  secretEncrypted String                          // AES-256-GCM, key from KMS/env, never plaintext
  verifiedAt      DateTime?                        // null until the user confirms one code
  createdAt       DateTime @default(now())
  user            User     @relation(fields: [userId], references: [id], onDelete: Cascade)
}

enum MfaType { TOTP }

// Auth.js v5 Prisma adapter models — standard shape, extended with one field:
model Account { /* Auth.js adapter fields */ }
model Session {
  /* Auth.js adapter fields, plus: */
  activeOrganizationId String?   // which org this browser session currently operates as
}
model VerificationToken { /* Auth.js adapter fields — used for OAuth email verification */ }

model PasswordResetToken {
  id        String   @id @default(uuid())
  userId    String
  tokenHash String   @unique            // sha256(token) — raw token never stored
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime @default(now())
}

model EmailVerificationToken {
  id        String   @id @default(uuid())
  userId    String
  tokenHash String   @unique
  email     String                     // the email being verified (supports email-change flow)
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime @default(now())
}
```

### Tenancy & Access

```prisma
model Organization {
  id               String   @id @default(uuid())
  name             String
  slug             String   @unique
  logoUrl          String?
  timezone         String   @default("UTC")        // IANA tz name
  defaultCurrency  String   @default("USD")         // ISO 4217
  status           OrgStatus @default(ACTIVE)
  createdByUserId  String
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt
  deletedAt        DateTime?

  members          OrganizationMember[]
  invites          OrganizationInvite[]
  roles            Role[]
  subscription     Subscription?
  featureOverrides OrganizationFeatureOverride[]
  auditLogs        AuditLog[]
  files            File[]
  settings         Setting[]
}

enum OrgStatus { ACTIVE SUSPENDED PENDING_DELETION }

model Role {
  id             String   @id @default(uuid())
  organizationId String
  name           String                            // "Owner" | "Admin" | "Manager" | "Staff" | custom
  isSystem       Boolean  @default(false)           // seeded default; cannot be deleted or renamed
  isOwnerRole    Boolean  @default(false)           // exactly one true row per org; special-cased
  createdAt      DateTime @default(now())

  organization   Organization @relation(fields: [organizationId], references: [id])
  permissions    RolePermission[]
  members        OrganizationMember[]

  @@unique([organizationId, name])
}

model Permission {
  id          String   @id @default(uuid())
  key         String   @unique                     // "members:invite", matches the code registry
  description String
  category    String                                // groups permissions in the roles UI
  roles       RolePermission[]
}

model RolePermission {
  roleId       String
  permissionId String
  role         Role       @relation(fields: [roleId], references: [id], onDelete: Cascade)
  permission   Permission @relation(fields: [permissionId], references: [id], onDelete: Cascade)
  @@id([roleId, permissionId])
}

model OrganizationMember {
  id               String     @id @default(uuid())
  organizationId   String
  userId           String
  roleId           String
  status           MemberStatus @default(ACTIVE)
  invitedByUserId  String?
  joinedAt         DateTime   @default(now())
  removedAt        DateTime?

  organization     Organization @relation(fields: [organizationId], references: [id])
  user             User         @relation(fields: [userId], references: [id])
  role             Role         @relation(fields: [roleId], references: [id])

  @@unique([organizationId, userId])
}

enum MemberStatus { ACTIVE SUSPENDED REMOVED }

model OrganizationInvite {
  id              String       @id @default(uuid())
  organizationId  String
  email           String       @db.Citext
  roleId          String
  tokenHash       String       @unique
  invitedByUserId String
  status          InviteStatus @default(PENDING)
  expiresAt       DateTime
  createdAt       DateTime     @default(now())

  organization    Organization @relation(fields: [organizationId], references: [id])

  @@unique([organizationId, email])
}

enum InviteStatus { PENDING ACCEPTED EXPIRED REVOKED }
```

### Subscription & Billing

```prisma
model Plan {
  id                 String   @id @default(uuid())
  key                String   @unique              // "starter" | "growth" | "scale"
  name               String
  priceMonthlyMinor  Int                            // integer minor units, never float
  priceYearlyMinor   Int
  currency           String   @default("USD")
  entitlements       Json                           // string[] of feature keys this plan grants
  limits             Json                           // { maxStaff: number, maxLocations: number, ... }
  isActive           Boolean  @default(true)
  sortOrder          Int      @default(0)
  subscriptions      Subscription[]
}

model Subscription {
  id                    String    @id @default(uuid())
  organizationId        String    @unique
  planId                String
  status                SubStatus @default(TRIALING)
  billingCycle          BillingCycle @default(MONTHLY)
  currentPeriodStart    DateTime
  currentPeriodEnd      DateTime
  trialEndsAt           DateTime?
  cancelAtPeriodEnd     Boolean   @default(false)
  stripeCustomerId      String?   @unique
  stripeSubscriptionId  String?   @unique
  createdAt             DateTime  @default(now())
  updatedAt             DateTime  @updatedAt

  organization          Organization @relation(fields: [organizationId], references: [id])
  plan                  Plan         @relation(fields: [planId], references: [id])
  invoices              Invoice[]
}

enum SubStatus { TRIALING ACTIVE PAST_DUE CANCELED PAUSED }
enum BillingCycle { MONTHLY YEARLY }

model Invoice {
  id                String   @id @default(uuid())
  subscriptionId    String
  organizationId    String
  stripeInvoiceId   String   @unique
  amountDueMinor    Int
  amountPaidMinor   Int
  currency          String
  status            InvoiceStatus
  issuedAt          DateTime
  dueAt             DateTime?
  paidAt            DateTime?
  hostedInvoiceUrl  String?
  pdfUrl            String?

  subscription      Subscription @relation(fields: [subscriptionId], references: [id])
}

enum InvoiceStatus { DRAFT OPEN PAID VOID UNCOLLECTIBLE }

// Idempotency guard for Stripe webhook delivery — see §5.4
model ProcessedWebhookEvent {
  stripeEventId String   @id
  processedAt   DateTime @default(now())
}
```

### Platform Concerns

```prisma
model FeatureFlag {
  id                 String   @id @default(uuid())
  key                String   @unique
  description        String
  isEnabledGlobally  Boolean  @default(false)
  rolloutPercentage  Int      @default(0)          // 0-100, deterministic bucketing — see §5.5
  createdAt          DateTime @default(now())

  overrides          OrganizationFeatureOverride[]
}

model OrganizationFeatureOverride {
  id             String  @id @default(uuid())
  organizationId String
  featureFlagId  String
  isEnabled      Boolean

  organization   Organization @relation(fields: [organizationId], references: [id])
  featureFlag    FeatureFlag  @relation(fields: [featureFlagId], references: [id], onDelete: Cascade)

  @@unique([organizationId, featureFlagId])
}

model AuditLog {
  id             String    @id @default(uuid())
  organizationId String?                            // null = platform-level event
  actorUserId    String?                             // null = system-initiated
  actorType      ActorType @default(USER)
  action         String                              // event registry key, e.g. "member.role_changed"
  entityType     String
  entityId       String
  before         Json?
  after          Json?
  metadata       Json?
  ipAddress      String?
  userAgent      String?
  createdAt      DateTime  @default(now())
  // No updatedAt/deletedAt — append-only, enforced by a DB trigger (§4.3 in ARCHITECTURE.md)
}

enum ActorType { USER SYSTEM }

model Notification {
  id             String    @id @default(uuid())
  userId         String
  organizationId String?
  category       String                              // event registry key
  title          String
  body           String
  linkUrl        String?
  readAt         DateTime?
  createdAt      DateTime  @default(now())
}

model NotificationPreference {
  id            String  @id @default(uuid())
  userId        String
  category      String
  inAppEnabled  Boolean @default(true)
  emailEnabled  Boolean @default(true)

  @@unique([userId, category])
}

model File {
  id               String     @id @default(uuid())
  organizationId   String
  uploadedByUserId String
  storageKey       String     @unique
  originalFilename String
  mimeType         String
  sizeBytes        Int
  checksum         String
  status           FileStatus @default(PENDING)
  createdAt        DateTime   @default(now())
  deletedAt        DateTime?

  organization     Organization @relation(fields: [organizationId], references: [id])
}

enum FileStatus { PENDING READY FAILED DELETED }

model Setting {
  id              String   @id @default(uuid())
  organizationId  String
  key             String
  value           Json
  updatedAt       DateTime @updatedAt
  updatedByUserId String

  organization    Organization @relation(fields: [organizationId], references: [id])

  @@unique([organizationId, key])
}
```

Every tenant-scoped model above (`Organization`'s children) gets an RLS policy per
`ARCHITECTURE.md §2` and a GIN trigram index on `OrganizationMember`/`User.name`/`User.email` for
the member search described in §5.9.

## 2. Permission Registry

Defined once in `src/lib/permissions.ts` as a const object (excerpt — implementation adds JSDoc
per key):

```
organization:update, organization:delete
members:view, members:invite, members:remove, members:update_role, members:transfer_ownership
roles:view, roles:create, roles:update, roles:delete
billing:view, billing:manage
audit_logs:view, audit_logs:export
settings:view, settings:update
files:view, files:upload, files:delete
```

### Default role matrix

| Permission                 | Owner     | Admin | Manager | Staff |
| -------------------------- | --------- | ----- | ------- | ----- |
| organization:update        | ✅        | ✅    | –       | –     |
| organization:delete        | ✅ (only) | –     | –       | –     |
| members:view               | ✅        | ✅    | ✅      | ✅    |
| members:invite             | ✅        | ✅    | ✅      | –     |
| members:remove             | ✅        | ✅    | –       | –     |
| members:update_role        | ✅        | ✅    | –       | –     |
| members:transfer_ownership | ✅ (only) | –     | –       | –     |
| roles:view                 | ✅        | ✅    | ✅      | –     |
| roles:create/update/delete | ✅        | ✅    | –       | –     |
| billing:view               | ✅        | ✅    | –       | –     |
| billing:manage             | ✅ (only) | –     | –       | –     |
| audit_logs:view / export   | ✅        | ✅    | –       | –     |
| settings:view              | ✅        | ✅    | ✅      | –     |
| settings:update            | ✅        | ✅    | –       | –     |
| files:view/upload          | ✅        | ✅    | ✅      | ✅    |
| files:delete               | ✅        | ✅    | ✅      | –     |

`Owner` and its permission set are not editable through the Roles UI (`isOwnerRole` guards this in
the `roles.update` procedure) — Admin/Manager/Staff are editable per-org from the moment Phase 1
ships, which is what makes Phase 3's "custom staff roles" additive rather than a rewrite.

## 3. API Surface (tRPC routers)

| Router            | Procedure                                          | Type                                                            | Notes                                                                |
| ----------------- | -------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------- |
| `auth`            | `register`                                         | public                                                          | email, password (zxcvbn-scored, min score 2), name                   |
|                   | `login`                                            | public                                                          | rate-limited 10/15min per IP+email                                   |
|                   | `logout`                                           | protected                                                       | deletes the session row                                              |
|                   | `verifyEmail`                                      | public                                                          | consumes `EmailVerificationToken`                                    |
|                   | `resendVerification`                               | protected                                                       | rate-limited 3/hour                                                  |
|                   | `forgotPassword`                                   | public                                                          | rate-limited 5/hour per IP; always returns success (no enumeration)  |
|                   | `resetPassword`                                    | public                                                          | consumes `PasswordResetToken`, invalidates all sessions              |
|                   | `changePassword`                                   | protected                                                       | requires current password                                            |
|                   | `changeEmail` / `confirmEmailChange`               | protected / public                                              | sets `pendingEmail`, verifies before swap                            |
|                   | `enrollMfa` / `verifyMfaEnrollment` / `disableMfa` | protected                                                       | TOTP, disable requires password re-entry                             |
|                   | `me`                                               | protected                                                       | current user + all memberships                                       |
| `organizations`   | `create`                                           | protected, requires `emailVerifiedAt`                           | seeds default roles + trial subscription                             |
|                   | `update`                                           | `permissionProcedure("organization:update")`                    |                                                                      |
|                   | `get`                                              | `orgProcedure`                                                  |                                                                      |
|                   | `switchActive`                                     | protected                                                       | updates `Session.activeOrganizationId`                               |
|                   | `delete`                                           | `permissionProcedure("organization:delete")`, Owner only        | soft delete, 30-day recovery                                         |
| `members`         | `list`                                             | `permissionProcedure("members:view")`                           | cursor-paginated, searchable                                         |
|                   | `invite`                                           | `permissionProcedure("members:invite")`                         |                                                                      |
|                   | `acceptInvite`                                     | protected                                                       | email on invite must match caller's email                            |
|                   | `revokeInvite`                                     | `permissionProcedure("members:invite")`                         |                                                                      |
|                   | `updateRole`                                       | `permissionProcedure("members:update_role")`                    | cannot target the Owner                                              |
|                   | `remove`                                           | `permissionProcedure("members:remove")`                         | blocked if target is sole Owner                                      |
|                   | `transferOwnership`                                | `permissionProcedure("members:transfer_ownership")`, Owner only |                                                                      |
| `roles`           | `list`                                             | `permissionProcedure("roles:view")`                             |                                                                      |
|                   | `create`                                           | `permissionProcedure("roles:create")`                           |                                                                      |
|                   | `update`                                           | `permissionProcedure("roles:update")`                           | structural edits blocked if `isSystem`; permission-set edits allowed |
|                   | `delete`                                           | `permissionProcedure("roles:delete")`                           | blocked if members assigned or `isSystem`                            |
| `billing`         | `getSubscription` / `listPlans`                    | `permissionProcedure("billing:view")`                           |                                                                      |
|                   | `createCheckoutSession` / `createPortalSession`    | `permissionProcedure("billing:manage")`                         | returns Stripe-hosted URL                                            |
|                   | `listInvoices`                                     | `permissionProcedure("billing:view")`                           |                                                                      |
| `webhooks.stripe` | —                                                  | Next.js route handler, not tRPC                                 | signature-verified, idempotent (§5.4)                                |
| `features`        | `getEffective`                                     | `orgProcedure`                                                  | `{ [featureKey]: boolean }` for the caller's org                     |
| `auditLogs`       | `list`                                             | `permissionProcedure("audit_logs:view")`                        | cursor-paginated, filterable                                         |
|                   | `export`                                           | `permissionProcedure("audit_logs:export")`                      | itself logged as an audit event                                      |
| `notifications`   | `list` / `unreadCount`                             | protected                                                       | self-scoped                                                          |
|                   | `markRead` / `markAllRead`                         | protected                                                       |                                                                      |
|                   | `getPreferences` / `updatePreferences`             | protected                                                       |                                                                      |
| `files`           | `createUploadUrl`                                  | `permissionProcedure("files:upload")`                           | pre-validates size/type against plan limits                          |
|                   | `confirmUpload`                                    | `orgProcedure`                                                  | server-side content-sniff before `READY`                             |
|                   | `delete`                                           | `permissionProcedure("files:delete")`                           |                                                                      |
| `search`          | `members`                                          | `permissionProcedure("members:view")`                           | Postgres full-text                                                   |
| `settings`        | `get`                                              | `permissionProcedure("settings:view")`                          |                                                                      |
|                   | `update`                                           | `permissionProcedure("settings:update")`                        |                                                                      |

## 4. Feature Design Detail

### 4.1 Authentication

**Business goal**: get an owner from "I found this product" to "I have a verified account" in
under a minute, without compromising on the security posture in `ARCHITECTURE.md §4`.

**Flow decision**: registration creates the account and signs the user in immediately (low
friction) — but `organizations.create` requires `emailVerifiedAt` to be set. This means a new
user can explore the product's marketing/onboarding shell right after registering, but can't
create real tenant data (and can't invite anyone, which is the actual spam/abuse vector) until
they've proven the email is real.

**Key edge cases**:

- Registration with an already-registered email returns a clear "already registered" error
  (registration, unlike forgot-password, is rate-limited instead of anonymized — a user blocked
  from knowing their own email is taken is worse UX than the enumeration risk, which is mitigated
  by rate limiting instead).
- `forgotPassword` always returns a generic success message regardless of whether the email
  exists — this endpoint anonymizes, registration does not; that split is intentional.
- OAuth sign-in with an email that already has a credentials account: if that email is verified,
  the OAuth account is linked to the existing `User`; if unverified, the user is asked to verify
  the original account first (prevents account takeover via an unverified email claim).
- Password reset token is single-use (`usedAt`) and resetting a password invalidates every
  existing `Session` for that user.
- MFA enrollment is two-step (generate secret → verify one code) so a `MfaMethod` row without
  `verifiedAt` is a dangling enrollment attempt, garbage-collected after 24h.
- Account lockout after 5 failed attempts is exponential (5th failure: 1 min, 6th: 5 min, 7th+:
  15 min cap) and itself writes an `AuditLog`/security-notification event — a user should learn
  by email that someone is trying their password.

### 4.2 Organizations & Membership

**Business goal**: let one business exist as a clean, isolated tenant, and let its owner bring
their team in without email back-and-forth outside the product.

**Key edge cases**: covered in `ARCHITECTURE.md §2`'s tenancy model, plus:

- Slug is derived from `name` on creation (slugified, collision-suffixed `-2`, `-3`, …) but is
  independently editable later; changing it does not change `id`, so no foreign keys move.
- A user can be a member of multiple organizations; `Session.activeOrganizationId` determines
  which one `orgProcedure` resolves for a given request, switchable via `organizations.switchActive`
  without a full re-login.
- Invite email already has a pending invite for the same org → the existing invite's `expiresAt`
  and `tokenHash` are refreshed rather than creating a duplicate row (unique constraint on
  `[organizationId, email]` enforces this at the DB level too).
- Accepting an invite while logged in as a _different_ user than the invited email is rejected
  with an explicit "this invite is for a different email" error, not a silent no-op.
- The sole `Owner` cannot remove themselves or be removed by an Admin — `members.remove` and
  `members.updateRole` both check `role.isOwnerRole` and reject if the target is the only Owner.
  Ownership changes hands only through the explicit, separately-permissioned
  `members.transferOwnership`, which is itself an audited, notified event to both parties.

### 4.3 Roles & Permissions

Covered in full in `ARCHITECTURE.md §3` and §2 above. Implementation note: `roles.delete` and
`roles.update` both reject when `role.isSystem` is true for structural changes (rename, delete)
but _do_ allow permission-set edits on the non-Owner system roles (Admin/Manager/Staff) — an org
can decide "our Managers should also see billing" without forking a whole new role.

### 4.4 Subscription & Billing

**Business goal**: every organization has a subscription state from the moment it exists (starts
`TRIALING` on a sensible default plan) — there is no "logged in with no plan" state to design
around elsewhere in the app.

**Integration**: Stripe Checkout for the initial subscribe/upgrade action, Stripe Customer Portal
for self-serve payment-method/cancel management — we do not build a custom card form (PCI scope,
and Stripe's hosted flows are better tested than anything we'd build in Phase 1).

**Key edge cases**:

- **Source of truth is the webhook, not the client redirect.** `createCheckoutSession` returns a
  URL and does nothing else to `Subscription` — the row is only created/updated when the
  `checkout.session.completed` / `customer.subscription.updated` webhook arrives. A user closing
  the tab after paying still ends up with a correct subscription once Stripe's webhook lands.
- **Idempotency**: every webhook's Stripe event ID is written to `ProcessedWebhookEvent` inside
  the same transaction as the state change; a retried delivery (Stripe retries on any non-2xx) is
  a no-op on the second delivery.
- **Signature verification** happens before any parsing — an invalid signature is a 400 and a
  security-audit log entry, never reaches business logic.
- Trial ending with no payment method attached moves `Subscription.status` to `PAST_DUE`
  (Stripe's own dunning emails handle payment retries); `hasFeature()` treats `PAST_DUE` as a
  reduced entitlement set defined per-plan (read access retained, write access to non-essential
  features suspended) rather than a hard lockout — a business's data should never become
  inaccessible over a lapsed card.
- Downgrading to a plan whose `limits.maxStaff` is below the org's current active member count is
  blocked by `billing.createCheckoutSession`'s plan-change path with an explicit count-of-what-
  to-reduce message, checked against real `OrganizationMember` rows, not cached counts.

### 4.5 Feature Flags & Entitlements

`hasFeature(org, key)` resolution order: `OrganizationFeatureOverride` (explicit, always wins) →
plan `entitlements` array → `FeatureFlag.isEnabledGlobally` → deterministic rollout bucket
(`hash(organizationId + key) % 100 < rolloutPercentage`, stable per org, not re-rolled per
request) → default `false`. One function, one place, called from both server procedures (to gate
actions) and `features.getEffective` (to gate UI).

### 4.6 Audit Logs

Every `permissionProcedure`-gated mutation in this phase writes an `AuditLog` row in the same
transaction as its effect (`ARCHITECTURE.md §7`). Viewing the audit log is not itself logged
(avoids self-referential noise); exporting it is (a bulk data export is a security-relevant
action regardless of what the data is).

### 4.7 Notifications Framework

Phase 1 wires the framework end-to-end with two real channels (in-app, email) and the events this
phase's own features produce: `member.invited`, `member.joined`, `member.removed`,
`member.role_changed`, `ownership.transferred`, `subscription.trial_ending`,
`subscription.past_due`, `security.new_login_location`, `security.password_changed`. Every
category defaults to both channels on; a user's `NotificationPreference` row (created lazily on
first change, defaulted at read-time otherwise per `ARCHITECTURE.md §11`) can turn either off
per-category.

### 4.8 File Upload

Direct-to-storage upload (client gets a signed PUT URL, never proxies file bytes through the
Next.js server): `files.createUploadUrl` checks the declared size/mime against the org's plan
limit and issues a time-limited signed URL; the client PUTs directly to storage; `files.confirmUpload`
HEADs the object, sniffs actual content type against the declared one, and flips `PENDING → READY`
(or `FAILED` and deletes the object, if the sniff disagrees). `PENDING` files older than 24h are
garbage-collected by a scheduled job — an abandoned upload never becomes an orphaned storage cost
or an unvalidated `READY` file.

### 4.9 Search

Postgres full-text search over `OrganizationMember` joined to `User` (name, email) via a
generated `tsvector` column + GIN index, scoped by the same RLS/`orgProcedure` boundary as every
other query — search can never return another organization's members. This is the Phase 1 search
surface; `ARCHITECTURE.md §10` documents why a dedicated search service isn't needed yet.

### 4.10 Settings

Organization-level settings that already have a clear shape (`name`, `timezone`, `defaultCurrency`,
`slug`, `logoUrl`) live as real columns on `Organization`. The `Setting` key/value table exists for
the long tail — Phase 1 uses it for exactly one real setting (`notifications.digestFrequency`) to
prove the mechanism end-to-end, not as an empty abstraction; later phases add keys to it without a
migration.

## 5. UI Surfaces

| Surface                       | Loading                              | Empty                                                  | Error                                                                        | Notes                                                     |
| ----------------------------- | ------------------------------------ | ------------------------------------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------- |
| Login / Register              | Skeleton form disabled during submit | –                                                      | Inline field errors + top-level alert for auth failures                      | Password field has a strength meter, not just a rule list |
| Verify email / reset password | Spinner while token validates        | –                                                      | "Link expired" state with a resend action, not a dead end                    |                                                           |
| Org onboarding (create org)   | –                                    | –                                                      | Slug-taken inline validation                                                 | First screen a verified user with zero orgs sees          |
| Org switcher                  | Skeleton list                        | "You're not part of any organization yet" + create CTA | –                                                                            | In the app shell header                                   |
| Team / Members                | Skeleton table                       | "Invite your first team member" CTA                    | Row-level error toast on failed role change                                  | Search box wired to `search.members`                      |
| Roles & Permissions           | Skeleton                             | –                                                      | Disabled delete with tooltip explaining why (system role / members assigned) | Permission checkboxes grouped by category                 |
| Billing                       | Skeleton cards                       | –                                                      | "Payment failed" banner linking to the Stripe portal                         | Plan comparison table, current plan highlighted           |
| Audit Log                     | Skeleton rows                        | "No activity yet"                                      | –                                                                            | Cursor-paginated ("Load more", not numbered pages)        |
| Notification inbox            | Skeleton list                        | "You're all caught up"                                 | –                                                                            | Bell icon with unread badge in the app shell              |
| Settings                      | Skeleton form                        | –                                                      | Inline field validation                                                      |                                                           |

Every surface above follows `ARCHITECTURE.md §13`'s token system (no ad-hoc color/radius),
§14's accessibility rules (labeled inputs, keyboard operability, no color-only status), and is
designed mobile-first per the same section.

## 6. Analytics Events

`user_registered`, `user_verified_email`, `user_logged_in`, `user_enabled_mfa`,
`organization_created`, `member_invited`, `member_invite_accepted`, `member_removed`,
`member_role_changed`, `ownership_transferred`, `subscription_started`, `subscription_upgraded`,
`subscription_canceled`, `feature_flag_evaluated` (sampled, not every call), `file_uploaded`,
`audit_log_exported`. Each event carries `organizationId` (where applicable) and no PII beyond
what's already in the product database — analytics is for product decisions, not a second copy of
user data.

## 7. Testing Plan

- **Unit**: `can()`, `hasFeature()`, the deterministic rollout bucketer, password/token hashing,
  the plan-downgrade staff-count check — pure functions, no HTTP.
- **Integration** (real Prisma against a test DB): full `register → verify → create org → invite
→ accept` flow; RBAC denial paths (a Staff member calling `billing.manage` gets `FORBIDDEN`);
  cross-tenant isolation (Org A cannot read Org B's members, audit logs, or files, asserted via
  both the app-layer query and a raw query to confirm RLS independently — per
  `ARCHITECTURE.md §15`); webhook idempotency (deliver the same Stripe event twice, assert one
  effect).
- **E2E** (Playwright): register → verify (via a test-only mailbox capture, not a real inbox) →
  create organization → invite a teammate → teammate accepts → owner views audit log showing both
  actions.

## 8. Definition of Done (this phase)

Every item in `docs/roadmap.md`'s Definition of Done, applied concretely: UI + API + DB +
permissions + validation implemented for every router in §3; audit events firing for every
mutation in §4.6; notifications firing per §4.7; loading/empty/error states per §5 built, not
placeholder; unit + integration + e2e tests per §7 passing; this document kept in sync with the
implementation if either drifts during build.
