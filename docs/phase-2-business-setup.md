# Phase 2: Business Setup

Scope per [`docs/roadmap.md`](roadmap.md): Business Creation Wizard, Business Profile, Locations,
Working Hours, Holidays, Rooms, Chairs, Equipment, Tax Configuration, Currency, Timezone,
Branding, Online Booking Configuration. Governed by [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) and
builds directly on [`phase-1-foundation.md`](phase-1-foundation.md) — every model here is
tenant-scoped the same way (app-layer extension + RLS), gated by the same `can()`/`orgProcedure`
machinery, and reuses `recordAudit`/notifications/analytics wiring rather than inventing new ones.

**Non-goals for Phase 2** (explicitly deferred, not oversights): staff assignment to
locations/shifts (Phase 3 — `Location` exists here as a place, not yet linked to who works there),
services/pricing (Phase 4), the actual public booking widget UI and availability engine (Phase 6/7
— `OnlineBookingSetting` in this phase only stores the _configuration_ a later phase's booking
engine will read). Currency and timezone already exist as `Organization` columns from Phase 1;
this phase adds the per-location override, not the concept.

## 1. Data Model

### Locations

```prisma
model Location {
  id              String         @id @default(uuid(7))
  organizationId  String
  name            String
  slug            String                              // unique per org, used in booking URLs later
  status          LocationStatus @default(ACTIVE)
  isPrimary       Boolean        @default(false)       // exactly one true per org; special-cased like Owner role
  timezone        String                                // IANA tz; defaults to Organization.timezone at creation, independently editable after
  address1        String?
  address2        String?
  city            String?
  state           String?
  postalCode      String?
  country         String?                              // ISO 3166-1 alpha-2
  phone           String?
  email           String?        @db.Citext
  createdAt       DateTime       @default(now())
  updatedAt       DateTime       @updatedAt
  deletedAt       DateTime?

  organization    Organization @relation(fields: [organizationId], references: [id])
  workingHours    WorkingHour[]
  holidays        Holiday[]
  rooms           Room[]
  chairs          Chair[]
  equipment       Equipment[]
  onlineBooking   OnlineBookingSetting?

  @@unique([organizationId, slug])
}

enum LocationStatus { ACTIVE INACTIVE }

model WorkingHour {
  id             String   @id @default(uuid(7))
  organizationId String
  locationId     String
  dayOfWeek      Int                                    // 0 = Sunday .. 6 = Saturday
  isClosed       Boolean  @default(false)
  openTime       String?                                // "HH:mm", 24h, local to Location.timezone
  closeTime      String?                                // null when isClosed

  location       Location @relation(fields: [locationId], references: [id])

  @@unique([locationId, dayOfWeek])
}

model Holiday {
  id                  String   @id @default(uuid(7))
  organizationId      String
  locationId          String
  name                String
  date                DateTime @db.Date                 // calendar date, no time component
  isRecurringAnnually Boolean  @default(false)
  createdAt           DateTime @default(now())

  location            Location @relation(fields: [locationId], references: [id])

  @@unique([locationId, date])
}
```

### Resources

```prisma
model Room {
  id             String         @id @default(uuid(7))
  organizationId String
  locationId     String
  name           String
  capacity       Int            @default(1)
  status         ResourceStatus @default(ACTIVE)
  createdAt      DateTime       @default(now())
  deletedAt      DateTime?

  location       Location @relation(fields: [locationId], references: [id])
  chairs         Chair[]

  @@unique([locationId, name])
}

model Chair {
  id             String         @id @default(uuid(7))
  organizationId String
  locationId     String
  roomId         String?                                // optional: a chair can stand alone at a location
  name           String
  status         ResourceStatus @default(ACTIVE)
  createdAt      DateTime       @default(now())
  deletedAt      DateTime?

  location       Location @relation(fields: [locationId], references: [id])
  room           Room?    @relation(fields: [roomId], references: [id])

  @@unique([locationId, name])
}

model Equipment {
  id             String         @id @default(uuid(7))
  organizationId String
  locationId     String
  name           String
  quantity       Int            @default(1)
  status         ResourceStatus @default(ACTIVE)
  createdAt      DateTime       @default(now())
  deletedAt      DateTime?

  location       Location @relation(fields: [locationId], references: [id])

  @@unique([locationId, name])
}

enum ResourceStatus { ACTIVE INACTIVE MAINTENANCE }
```

`Room`/`Chair`/`Equipment` are deliberately thin in Phase 2 — no scheduling logic, no capacity
math, just the inventory of physical resources that Phase 4 (service resource requirements) and
Phase 6 (booking conflict detection) will reference by id. `deletedAt` (soft delete, not hard) so
Phase 6 booking history can still resolve a resource that's since been retired.

### Tax

```prisma
model TaxRate {
  id             String   @id @default(uuid(7))
  organizationId String
  name           String                                 // "Sales Tax", "VAT", "GST"
  rateBps        Int                                     // basis points: 825 = 8.25%. Integer, never float.
  isDefault      Boolean  @default(false)                // applied to new services/products unless overridden (Phase 4/8)
  isActive       Boolean  @default(true)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  organization   Organization @relation(fields: [organizationId], references: [id])
}
```

Org-level, not per-location: most orgs in scope (salons, spas, clinics) operate under one tax
jurisdiction even with multiple locations; a location-level override is a Phase 8 (POS) concern if
it turns out to be needed, not a Phase 2 one — adding `locationId` later is a nullable column, not
a rewrite.

### Online Booking Configuration

```prisma
model OnlineBookingSetting {
  id                      String   @id @default(uuid(7))
  organizationId          String
  locationId              String   @unique
  isEnabled               Boolean  @default(false)
  widgetSlug              String   @unique              // public URL segment, independent of Location.slug
  bookingWindowDays       Int      @default(30)          // how far in advance a customer can book
  minNoticeMinutes        Int      @default(60)          // can't book inside this window from now
  cancellationWindowHours Int      @default(24)
  requireDeposit          Boolean  @default(false)
  createdAt               DateTime @default(now())
  updatedAt               DateTime @updatedAt

  location                Location @relation(fields: [locationId], references: [id])
}
```

One row per location, created lazily on first `onlineBooking.update` call (not at location
creation) — most of Phase 2's own testing/dev flow never touches it, and Phase 6/7 are what
actually make it load-bearing. `isEnabled` defaults `false` so a location never appears bookable
before its owner has actually reviewed these settings once.

### Branding (extends `Organization`, no new table)

```prisma
// Added to the existing Organization model (phase-1-foundation.md §1):
  description     String?
  brandColor      String?   // hex, e.g. "#0EA5A4"
  coverImageUrl   String?
```

Same reasoning as Phase 1 §4.10: a setting with a known shape is a real column, not a `Setting`
row. `logoUrl`/`timezone`/`defaultCurrency` already exist; this just rounds out the profile fields
the roadmap's "Branding" bullet asks for.

Every new tenant-scoped model above gets an `appos_tenant_isolation` RLS policy identical in shape
to Phase 1's (`ARCHITECTURE.md §2`) — strict, no platform-admin bypass, since none of this data has
a legitimate cross-tenant read path (unlike `OrganizationInvite`/`OrganizationMember` in Phase 1).

## 2. Permission Registry

New keys added to `src/lib/permissions.ts`'s `PERMISSIONS` array (Phase 1's registry, extended,
not replaced):

```
locations:view, locations:create, locations:update, locations:delete
resources:view, resources:manage        // covers Room + Chair + Equipment; one operational unit, not three
tax:view, tax:manage
online_booking:view, online_booking:manage
```

### Default role matrix (additions)

| Permission              | Owner | Admin | Manager | Staff |
| ----------------------- | ----- | ----- | ------- | ----- |
| locations:view          | ✅    | ✅    | ✅      | ✅    |
| locations:create/update | ✅    | ✅    | –       | –     |
| locations:delete        | ✅    | ✅    | –       | –     |
| resources:view          | ✅    | ✅    | ✅      | ✅    |
| resources:manage        | ✅    | ✅    | ✅      | –     |
| tax:view                | ✅    | ✅    | –       | –     |
| tax:manage              | ✅    | ✅    | –       | –     |
| online_booking:view     | ✅    | ✅    | ✅      | –     |
| online_booking:manage   | ✅    | ✅    | –       | –     |

Locations sit next to `organization:*` in sensitivity (deleting one has real business
consequences) — Manager gets view only, same tier as Phase 1's `organization:update`. Resources
are day-to-day operational tools a Manager should be able to add/retire without an Admin, closer
to Phase 1's `files:*` tier.

## 3. API Surface (tRPC routers)

| Router          | Procedure                                                 | Type                                           | Notes                                                                   |
| --------------- | --------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| `locations`     | `list`                                                    | `permissionProcedure("locations:view")`        | includes working hours + holiday count per row                          |
|                 | `get`                                                     | `permissionProcedure("locations:view")`        | full detail incl. working hours + holidays                              |
|                 | `create`                                                  | `permissionProcedure("locations:create")`      | first location for an org is auto-`isPrimary`                           |
|                 | `update`                                                  | `permissionProcedure("locations:update")`      |                                                                         |
|                 | `delete`                                                  | `permissionProcedure("locations:delete")`      | blocked if `isPrimary` or the org's only location                       |
|                 | `setPrimary`                                              | `permissionProcedure("locations:update")`      | atomically flips the old primary off                                    |
|                 | `updateWorkingHours`                                      | `permissionProcedure("locations:update")`      | replaces all 7 rows for a location in one call                          |
|                 | `addHoliday` / `removeHoliday`                            | `permissionProcedure("locations:update")`      |                                                                         |
| `resources`     | `listRooms` / `listChairs` / `listEquipment`              | `permissionProcedure("resources:view")`        | scoped by `locationId` query param                                      |
|                 | `createRoom` / `updateRoom` / `deleteRoom`                | `permissionProcedure("resources:manage")`      |                                                                         |
|                 | `createChair` / `updateChair` / `deleteChair`             | `permissionProcedure("resources:manage")`      |                                                                         |
|                 | `createEquipment` / `updateEquipment` / `deleteEquipment` | `permissionProcedure("resources:manage")`      |                                                                         |
| `tax`           | `list`                                                    | `permissionProcedure("tax:view")`              |                                                                         |
|                 | `create` / `update` / `delete`                            | `permissionProcedure("tax:manage")`            | exactly one `isDefault` enforced app-side in a transaction              |
| `onlineBooking` | `get`                                                     | `permissionProcedure("online_booking:view")`   | creates a default (disabled) row lazily if none exists for the location |
|                 | `update`                                                  | `permissionProcedure("online_booking:manage")` | validates `widgetSlug` uniqueness across the platform, not just the org |

## 4. Feature Design Detail

### 4.1 Business Creation Wizard

Not a new backend concept — a UI flow (`/onboarding/business-setup`) composing existing and new
procedures in sequence after `organizations.create` (Phase 1): profile (name/description/branding,
already collected or editable) → first location (address, timezone inherited from the org) →
working hours (a sensible Mon–Fri 9–5 default pre-filled, editable, "closed" toggle per day) →
review. Each step saves via its own mutation as the user advances (no giant final submit) so
closing the tab mid-wizard never loses earlier steps — consistent with Phase 1's
"source of truth is the write, not the client state" principle. The wizard is skippable after the
location step; a business can go live with zero rooms/chairs/equipment/tax/online-booking config,
which is why none of those are required at organization-creation time.

### 4.2 Locations

**Business goal**: let a business operate from one address on day one and add more later without
a data-model migration — multi-location is Fresha/Booksy table stakes, not a later add-on.

**Key edge cases**:

- First location created for an org is forced `isPrimary = true` server-side, regardless of what
  the client sends — an org is never left with zero primary locations.
- `setPrimary` and the creation of a second `isPrimary: true` location both run inside a
  transaction that flips the previous primary off in the same write — mirrors the Owner-role
  singleton pattern from Phase 1 (`isOwnerRole`).
- Deleting a location is a soft delete (`deletedAt`) and is rejected outright (not just warned) if
  it's the org's only location or currently primary — an org can't delete itself into a state with
  no usable location. Deleting a non-primary, non-last location is allowed even with rooms/chairs/
  equipment underneath it (those soft-delete in cascade — a location closing is a real business
  event, not blocked by its own fixtures).
- `WorkingHour.updateWorkingHours` replaces all 7 day-rows atomically (delete+recreate in one
  transaction) rather than a partial PATCH — a week schedule is one coherent unit, and partial
  updates risk a day silently reverting to a stale open/close time from a race between two admins.
- Holiday dates are stored as `@db.Date` (no time/timezone component) — a closure is "all of
  March 25th" in the location's own timezone, not a UTC instant that could shift across a
  day boundary for locations in different timezones.

### 4.3 Rooms, Chairs, Equipment

**Business goal**: give a business the physical resource inventory that later phases (service
resource requirements in Phase 4, booking conflict detection in Phase 6) attach real scheduling
logic to — Phase 2's job is just to make the inventory correct and manageable, not to schedule it.

**Key edge cases**:

- Deleting a `Room` with chairs assigned soft-deletes the chairs too (in the same transaction) —
  mirrors the location-deletion cascade reasoning above.
- A `Chair` can exist without a `Room` (`roomId` nullable) — many salons have open-floor chairs
  with no room concept at all; forcing a room would misrepresent the business.
- `name` uniqueness is scoped to `(locationId, name)`, not globally — "Room 1" is a fine name at
  two different locations of the same org.
- `ResourceStatus.MAINTENANCE` exists distinct from `INACTIVE` so Phase 6's booking engine can
  later render a different, more informative "temporarily unavailable" state versus "retired" —
  both are excluded from availability, the distinction is UI/reporting only in this phase.

### 4.4 Tax Configuration

**Business goal**: capture the tax rate(s) a business charges so Phase 4 (service pricing) and
Phase 8 (checkout) don't have to invent tax handling under deadline later.

**Key edge cases**:

- `rateBps` is an integer (basis points), never a float — same "integer minor units" discipline as
  `Plan.priceMonthlyMinor` in Phase 1, for the same reason (float rounding in money/rate math is a
  real bug class, not a style preference).
- Exactly one `TaxRate` per org may have `isDefault: true`; setting a new default unsets the old
  one in the same transaction, enforced app-side (no partial unique index for this shape in
  Postgres without a filtered index, which is the alternative if this needs to move to the DB
  layer later).
- Deleting the current default `isDefault` rate is rejected with an explicit error rather than
  silently leaving the org with none — Phase 4/8 will assume a default exists.

### 4.5 Online Booking Configuration

**Business goal**: let a business configure the rules its future public booking widget (Phase 6/7)
will enforce, without building the widget itself yet — configuration and consumption are separate
concerns, and building the config screen now means Phase 6 starts from "read settings," not
"design settings under a booking-engine deadline."

**Key edge cases**:

- `widgetSlug` is globally unique (not per-org) because it becomes a public URL segment
  (`/book/{widgetSlug}`) — validated against the whole `OnlineBookingSetting` table, not scoped by
  organization like `Location.slug` is.
- The row is created lazily on first `update`, not at location-creation time — most Phase 2 test
  coverage and early-adopter usage never touches online booking, and an all-default row for every
  location would just be dead data until Phase 6 exists to read it.
- `get` still works before any row exists — returns an in-memory default-shaped object
  (`isEnabled: false`, sensible defaults) rather than 404, so the settings UI always has something
  to render.

### 4.6 Branding & Business Profile

`Organization.description`/`brandColor`/`coverImageUrl` are edited through the existing
`organizations.update` procedure (Phase 1) — no new router. `brandColor` is validated as a 6-digit
hex string; `coverImageUrl` goes through the same Phase 1 file-upload flow as `logoUrl` (signed
upload → `files.confirmUpload` → URL stored back onto the org).

## 5. UI Surfaces

| Surface                            | Loading        | Empty                                                         | Error                                                          | Notes                                                  |
| ---------------------------------- | -------------- | ------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------ |
| Business setup wizard              | Step skeleton  | –                                                             | Inline field validation per step                               | Reachable from onboarding and later from Settings      |
| Locations list                     | Skeleton table | "Add your first location" CTA                                 | Row-level error toast                                          | Primary location badge; search/filter by status        |
| Location detail (hours/holidays)   | Skeleton form  | "No holidays added" for the holiday list                      | Inline validation (close time after open time, etc.)           | Weekly hours grid + holiday date picker                |
| Resources (rooms/chairs/equipment) | Skeleton table | "No rooms yet" / "No chairs yet" / "No equipment yet" per tab | Row-level error toast                                          | Tabbed by resource type, scoped to a selected location |
| Tax settings                       | Skeleton table | "No tax rates configured" CTA                                 | Inline validation; blocked-delete tooltip for the default rate | Rate shown as a percentage, stored as bps              |
| Online booking settings            | Skeleton form  | –                                                             | `widgetSlug` taken → inline conflict error                     | Live preview of the public booking URL                 |

All surfaces follow `ARCHITECTURE.md §13`/§14 (token system, accessibility, mobile-first) — same
as Phase 1, no new conventions introduced.

## 6. Analytics Events

`location_created`, `location_updated`, `location_deleted`, `location_set_primary`,
`working_hours_updated`, `holiday_added`, `holiday_removed`, `room_created`, `chair_created`,
`equipment_created`, `resource_deleted`, `tax_rate_created`, `tax_rate_updated`,
`online_booking_configured`, `online_booking_enabled`. Same carrying convention as Phase 1
(`organizationId`, no PII beyond what's in the product DB).

## 7. Testing Plan

- **Unit**: bps↔percentage formatting, working-hours validation (close after open, valid day
  range), widget-slug format validation.
- **Integration** (real Prisma + RLS against a test DB): full `create org → create location →
becomes primary automatically` flow; primary-location reassignment; delete-blocked-on-last/
  primary-location; room→chair cascade soft-delete; tax default-uniqueness enforcement;
  cross-tenant isolation for every new model (Org A cannot read Org B's locations/resources/tax/
  online-booking settings) — same dual app-layer + raw-RLS assertion pattern as Phase 1 §7.
- **E2E** (Playwright): sign in as an existing Owner (seeded org from Phase 1's fixtures) → run the
  business setup wizard → add a second location → configure working hours and a holiday → add a
  room and two chairs → set a tax rate → enable online booking → verify all of it persists across
  a reload.

## 8. Definition of Done (this phase)

Every item in `docs/roadmap.md`'s Definition of Done, applied concretely: UI + API + DB +
permissions + validation implemented for every router in §3; audit events on every mutation
(reusing Phase 1's `recordAudit`); analytics per §6; loading/empty/error states per §5 built, not
placeholder; unit + integration + e2e tests per §7 passing; this document kept in sync with the
implementation if either drifts during build.
