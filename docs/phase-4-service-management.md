# Phase 4: Service Management

Scope per [`docs/roadmap.md`](roadmap.md): Categories, Services, Add-ons, Packages, Memberships,
Gift Cards, Dynamic Pricing, Duration Rules, Product Consumption, Equipment Requirements, Skill
Requirements, Room Requirements. Builds on Phase 2's `Location`/`Room`/`Equipment`/`TaxRate` and
Phase 3's `Skill` — this phase is the catalog of what a business sells, not the booking engine
that sells it.

**Non-goals for Phase 4** (explicitly deferred, not oversights): actual availability/booking
against a service (Phase 6 — this phase defines _what_ can be booked, not scheduling it); customer
purchase, redemption, or balance tracking for gift cards/memberships/packages (Phase 5 CRM doesn't
have a `Customer` model yet, and the money-movement itself is Phase 8 POS — this phase defines the
sellable _products_, not the ledger); **Product Consumption** is fully deferred — it requires a
`Product`/inventory model that doesn't exist until Phase 9, so nothing in this phase references it;
real-time demand-based dynamic pricing (needs booking-volume data from Phase 6) — "Dynamic Pricing"
here means named price/duration variants a staff member picks at booking time (e.g. "Express" vs
"Deluxe"), not an auto-adjusting algorithm.

## 1. Data Model

### Categories & Services

```prisma
model ServiceCategory {
  id             String   @id @default(uuid(7))
  organizationId String
  name           String
  description    String?
  sortOrder      Int      @default(0)
  isActive       Boolean  @default(true)
  createdAt      DateTime @default(now())

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  services     Service[]

  @@unique([organizationId, name])
}

model Service {
  id                  String        @id @default(uuid(7))
  organizationId      String
  categoryId          String?
  name                String
  description         String?
  durationMinutes     Int
  priceMinor          Int
  currency            String        @default("USD")
  bufferBeforeMinutes Int           @default(0)
  bufferAfterMinutes  Int           @default(0)
  requiresRoom        Boolean       @default(false)
  taxRateId           String?
  status              ServiceStatus @default(ACTIVE)
  createdAt           DateTime      @default(now())
  updatedAt           DateTime      @updatedAt

  organization  Organization           @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  category      ServiceCategory?       @relation(fields: [categoryId], references: [id], onDelete: SetNull)
  priceOptions  ServicePriceOption[]
  addOnLinks    ServiceAddOnLink[]
  skillReqs     ServiceSkillRequirement[]
  equipmentReqs ServiceEquipmentRequirement[]
  packageItems  PackageItem[]

  @@index([organizationId, status])
}

enum ServiceStatus { ACTIVE INACTIVE }

// "Dynamic Pricing" / "Duration Rules": named duration+price variants a staff member picks at
// booking time (e.g. "Short — 30 min — $40" vs "Full — 60 min — $70"). Absent any row, the
// Service's own durationMinutes/priceMinor is the only option — this table is additive, not a
// replacement for the base fields.
model ServicePriceOption {
  id              String   @id @default(uuid(7))
  organizationId  String
  serviceId       String
  label           String
  durationMinutes Int
  priceMinor      Int
  sortOrder       Int      @default(0)
  createdAt       DateTime @default(now())

  service Service @relation(fields: [serviceId], references: [id], onDelete: Cascade)

  @@unique([serviceId, label])
}
```

### Add-ons

```prisma
model ServiceAddOn {
  id              String       @id @default(uuid(7))
  organizationId  String
  name            String
  description     String?
  priceMinor      Int
  durationMinutes Int          @default(0)
  status          ServiceStatus @default(ACTIVE)
  createdAt       DateTime     @default(now())

  organization Organization       @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  serviceLinks ServiceAddOnLink[]

  @@unique([organizationId, name])
}

model ServiceAddOnLink {
  serviceId      String
  addOnId        String
  organizationId String

  service Service      @relation(fields: [serviceId], references: [id], onDelete: Cascade)
  addOn   ServiceAddOn @relation(fields: [addOnId], references: [id], onDelete: Cascade)

  @@id([serviceId, addOnId])
}
```

### Packages

```prisma
model Package {
  id             String        @id @default(uuid(7))
  organizationId String
  name           String
  description    String?
  priceMinor     Int
  validityDays   Int?                                // null = never expires
  status         ServiceStatus @default(ACTIVE)
  createdAt      DateTime      @default(now())

  organization Organization  @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  items        PackageItem[]

  @@unique([organizationId, name])
}

model PackageItem {
  id             String @id @default(uuid(7))
  organizationId String
  packageId      String
  serviceId      String
  quantity       Int    @default(1)

  package Package @relation(fields: [packageId], references: [id], onDelete: Cascade)
  service Service @relation(fields: [serviceId], references: [id], onDelete: Cascade)

  @@unique([packageId, serviceId])
}
```

`Cascade` on `PackageItem.service`, matching every other tenant relation in the schema — not
`Restrict`. The app never hard-deletes a `Service` row (`services.delete` only flips
`status: INACTIVE`, same soft-retirement pattern as Phase 2/3), and `organizations.delete` is
itself a soft delete (`status: PENDING_DELETION`), so a real cascading `Service` deletion never
happens through the product. `Restrict` was tried first on the theory that it would be a harmless
defensive constraint; in practice it only ever fought legitimate full-tenant cascade cleanup (e.g.
test teardown deleting an `Organization` and everything under it) without protecting any real
runtime path, so it was corrected to `Cascade` for consistency with the rest of the schema.

### Memberships

```prisma
model MembershipPlan {
  id             String        @id @default(uuid(7))
  organizationId String
  name           String
  description    String?
  priceMinor     Int
  billingCycle   BillingCycle                       // reuses Phase 1's enum (MONTHLY | YEARLY)
  discountBps    Int           @default(0)           // member discount applied to non-included services
  status         ServiceStatus @default(ACTIVE)
  createdAt      DateTime      @default(now())

  organization Organization             @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  benefits     MembershipPlanBenefit[]
}

model MembershipPlanBenefit {
  id                String @id @default(uuid(7))
  organizationId    String
  membershipPlanId  String
  serviceId         String
  creditsPerPeriod  Int    @default(1)                // included sessions per billing cycle

  membershipPlan MembershipPlan @relation(fields: [membershipPlanId], references: [id], onDelete: Cascade)
  service        Service        @relation(fields: [serviceId], references: [id], onDelete: Cascade)

  @@unique([membershipPlanId, serviceId])
}
```

### Gift Cards

```prisma
model GiftCardProduct {
  id             String        @id @default(uuid(7))
  organizationId String
  name           String
  valueMinor     Int
  status         ServiceStatus @default(ACTIVE)
  createdAt      DateTime      @default(now())

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)

  @@unique([organizationId, name])
}
```

A sellable denomination, not an issued card with a balance — issuing (generating a redeemable
code, tracking remaining balance, redemption at checkout) is Phase 8 POS's job, once there's a
checkout flow to issue one from.

### Skill & Equipment Requirements

```prisma
model ServiceSkillRequirement {
  serviceId      String
  skillId        String
  organizationId String

  service Service @relation(fields: [serviceId], references: [id], onDelete: Cascade)
  skill   Skill   @relation(fields: [skillId], references: [id], onDelete: Cascade)

  @@id([serviceId, skillId])
}

model ServiceEquipmentRequirement {
  serviceId      String
  equipmentId    String
  organizationId String
  quantity       Int    @default(1)

  service   Service   @relation(fields: [serviceId], references: [id], onDelete: Cascade)
  equipment Equipment @relation(fields: [equipmentId], references: [id], onDelete: Cascade)

  @@id([serviceId, equipmentId])
}
```

Reuses Phase 3's `Skill` and Phase 2's `Equipment` directly — Phase 6's smart scheduling reads
these two join tables plus `Service.requiresRoom` to filter which staff/rooms/equipment a booking
can be assigned to; Phase 4's job is just to make that data capturable and correct, not to
consume it yet. "Room Requirements" is `Service.requiresRoom: Boolean`, not a join to a specific
`Room` — room _assignment_ is a per-booking decision (Phase 6), not a fixed service property.

Every tenant-scoped model above gets the same strict `appos_tenant_isolation` RLS policy as
Phase 1–3.

## 2. Permission Registry

```
categories:view, categories:manage
services:view, services:create, services:update, services:delete
addons:view, addons:manage
packages:view, packages:manage
memberships:view, memberships:manage
gift_cards:view, gift_cards:manage
```

### Default role matrix (additions)

| Permission                    | Owner | Admin | Manager | Staff     |
| ----------------------------- | ----- | ----- | ------- | --------- |
| categories:view/manage        | ✅    | ✅    | ✅      | view only |
| services:view                 | ✅    | ✅    | ✅      | ✅        |
| services:create/update/delete | ✅    | ✅    | –       | –         |
| addons:view/manage            | ✅    | ✅    | ✅      | view only |
| packages:view/manage          | ✅    | ✅    | ✅      | view only |
| memberships:view/manage       | ✅    | ✅    | –       | –         |
| gift_cards:view/manage        | ✅    | ✅    | –       | –         |

Categories/add-ons/packages sit at Phase 2's `resources:manage` tier (Manager can run day-to-day
catalog upkeep). Memberships and gift cards are revenue/liability-bearing products — Admin+ only,
same tier as Phase 1's `billing:manage`.

## 3. API Surface (tRPC routers)

| Router        | Procedure                                           | Type                                               | Notes                                          |
| ------------- | --------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| `categories`  | `list` / `create` / `update` / `delete`             | `permissionProcedure("categories:view"/"manage")`  | delete blocked if services assigned            |
| `services`    | `list` / `get`                                      | `permissionProcedure("services:view")`             | includes category, price options, requirements |
|               | `create` / `update`                                 | `permissionProcedure("services:create"/"update")`  |                                                |
|               | `delete`                                            | `permissionProcedure("services:delete")`           | status → INACTIVE, not a row delete            |
|               | `addPriceOption` / `removePriceOption`              | `permissionProcedure("services:update")`           |                                                |
|               | `setSkillRequirements` / `setEquipmentRequirements` | `permissionProcedure("services:update")`           | replace-all-set pattern, like Phase 2/3 hours  |
| `addons`      | `list` / `create` / `update` / `delete`             | `permissionProcedure("addons:view"/"manage")`      |                                                |
|               | `linkToService` / `unlinkFromService`               | `permissionProcedure("addons:manage")`             |                                                |
| `packages`    | `list` / `create` / `update` / `delete`             | `permissionProcedure("packages:view"/"manage")`    | items set atomically on create/update          |
| `memberships` | `list` / `create` / `update` / `delete`             | `permissionProcedure("memberships:view"/"manage")` | benefits set atomically                        |
| `giftCards`   | `list` / `create` / `update` / `delete`             | `permissionProcedure("gift_cards:view"/"manage")`  |                                                |

## 4. Feature Design Detail

### 4.1 Categories & Services

**Business goal**: the catalog every later phase (booking, POS, marketing) reads from — a service
needs a name, price, and duration to exist meaningfully; everything else is optional refinement.

**Key edge cases**: `categories.delete` is blocked while any service references it (an orphaned
service with no category is a worse UX than a blocked delete with a clear count); deleting a
category is never forced to cascade — reassign or delete the services first, same reasoning as
Phase 2's tax-rate-default protection; `services.delete` sets `status: INACTIVE` (never a row
delete) because `PackageItem`, `MembershipPlanBenefit`, and the requirement join tables all
foreign-key to it, and — looking ahead — Phase 6 booking history will too.

### 4.2 Add-ons & Packages

**Business goal**: let a business sell more than the bare service — an add-on extends one booking
(extra time, extra charge); a package bundles multiple sessions at a discount, paid upfront.

**Key edge cases**: `ServiceAddOnLink` is a pure join with no extra fields — an add-on's price is
its own, not service-specific, so "same add-on, different price per service" isn't supported in
Phase 4 (no real business case surfaced for it yet, and it's additive to add later); a package's
`items` are replaced atomically on update (delete all `PackageItem` rows for the package, recreate)
— same pattern as Phase 2/3's "replace all N rows" for working hours, chosen for the same reason
(a package's contents are one coherent unit, not independently PATCHable rows).

### 4.3 Memberships & Gift Cards

**Business goal**: capture the _offer_ — what a membership includes and costs, what gift card
denominations are sold — so Phase 5 (customer-facing membership assignment) and Phase 8 (purchase/
redemption) have a real product to attach to instead of inventing one under their own deadline.

**Key edge cases**: `MembershipPlan.discountBps` applies to services _not_ covered by a
`MembershipPlanBenefit` credit — the two mechanisms (included credits vs. a blanket discount) are
independent and both optional per plan, since real membership models mix "N included visits" with
"10% off everything else" in varying combinations; `GiftCardProduct` intentionally has no `code`,
`balance`, or `expiresAt` — those belong to an _issued_ gift card, a Phase 8 concept, not the
product definition.

### 4.4 Skill & Equipment Requirements

**Business goal**: let a service declare what it needs to be performed correctly — matters
immediately for Phase 3's staff directory (which skills are in demand) and becomes load-bearing
once Phase 6's scheduling engine exists.

**Key edge cases**: `setSkillRequirements`/`setEquipmentRequirements` both replace-all rather than
add/remove one at a time from the UI's perspective (the service call takes the full desired set) —
mirrors the working-hours atomic-replace pattern; equipment requirements carry a `quantity` (a
service might need 2 of a shared equipment resource), skill requirements don't (a skill is binary —
either required or not, no "2 units of Coloring skill" concept).

## 5. UI Surfaces

| Surface        | Loading        | Empty                                       | Error                                      | Notes                                                  |
| -------------- | -------------- | ------------------------------------------- | ------------------------------------------ | ------------------------------------------------------ |
| Categories     | Skeleton list  | "Add your first category" CTA               | Blocked-delete tooltip (services assigned) | Simple reorderable-by-sortOrder list                   |
| Services list  | Skeleton grid  | "Add your first service" CTA                | Row-level error toast                      | Grouped by category, status badge                      |
| Service detail | Skeleton form  | –                                           | Inline validation                          | Tabs: Details, Pricing, Requirements                   |
| Add-ons        | Skeleton table | "No add-ons yet" CTA                        | Inline validation                          | Per-service linking done from the service detail page  |
| Packages       | Skeleton table | "No packages yet" CTA                       | Inline validation                          | Item picker shows running total price vs. bundle price |
| Memberships    | Skeleton table | "No membership plans yet" CTA               | Inline validation                          | Benefit list + discount field                          |
| Gift cards     | Skeleton table | "No gift card denominations configured" CTA | Inline validation                          |                                                        |

Follows `ARCHITECTURE.md` §13/§14 conventions — no new patterns.

## 6. Analytics Events

`category_created`, `service_created`, `service_updated`, `service_retired`, `price_option_added`,
`addon_created`, `addon_linked`, `package_created`, `membership_plan_created`,
`gift_card_product_created`.

## 7. Testing Plan

- **Integration**: category-delete blocked with services assigned; service create/update/retire;
  price option add/remove; add-on link/unlink; package item atomic replace; membership benefit
  atomic replace; skill/equipment requirement atomic replace; cross-tenant isolation for every new
  table.
- **E2E**: not added this phase (same reasoning as Phase 3 §7) — covered by a scripted smoke pass.

## 8. Definition of Done (this phase)

Every item in `docs/roadmap.md`'s Definition of Done, applied concretely: UI + API + DB +
permissions + validation for every router in §3; audit events on every mutation; loading/empty/
error states per §5; integration tests per §7 passing; this document kept in sync with the
implementation if either drifts during build.
