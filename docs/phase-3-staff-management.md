# Phase 3: Staff Management

Scope per [`docs/roadmap.md`](roadmap.md): Staff CRUD, Skills, Certifications, Working Hours,
Shift Management, Breaks, Leave Management, Payroll, Commission, Tips, Targets, Performance,
Attendance, Documents. Builds on [`phase-1-foundation.md`](phase-1-foundation.md) (org/member/role
plumbing) and [`phase-2-business-setup.md`](phase-2-business-setup.md) (`Location`) — every model
here is tenant-scoped the same way, gated by the same `can()`/`orgProcedure` machinery.

**Non-goals for Phase 3** (explicitly deferred, not oversights): actual payroll
calculation/disbursement/tax withholding (needs a payroll processor integration — Phase 3 stores
pay rate and commission _configuration_ only, the number a future payroll run would read);
commission/tip amounts computed against real transactions (Phase 8 POS doesn't exist yet — Phase 3
stores the _rule_, not a ledger); performance metrics computed from real bookings/revenue (Phase
6/8/11 — Phase 3's "Performance" is a manual review record, not a dashboard); time-clock
hardware/geofencing for attendance (Phase 3 stores self-reported or manually-entered clock
events). "Roles" in the roadmap's Phase 3 list is Phase 1's access-control `Role` (Owner/Admin/
Manager/Staff) — Phase 3 does not introduce a second, competing role concept; a staff member's job
title is a free-text field on their profile, not a role.

## 1. Data Model

### Staff Profile

A `StaffProfile` is a 1:1 extension of Phase 1's `OrganizationMember` — not every org member is
necessarily bookable staff (an Admin who only handles the front desk might have no profile), and
not every field on a person belongs on the identity/access model `OrganizationMember` already
carries.

```prisma
model StaffProfile {
  id              String         @id @default(uuid(7))
  organizationId  String
  memberId        String         @unique          // OrganizationMember.id — one profile per member
  jobTitle        String?
  employmentType  EmploymentType @default(FULL_TIME)
  status          StaffStatus    @default(ACTIVE)
  hireDate        DateTime?      @db.Date
  terminationDate DateTime?      @db.Date
  bio             String?
  calendarColor   String?                          // hex; used by Phase 6/7's calendar, stored now
  createdAt       DateTime       @default(now())
  updatedAt       DateTime       @updatedAt

  organization Organization       @relation(fields: [organizationId], references: [id])
  member       OrganizationMember @relation(fields: [memberId], references: [id], onDelete: Cascade)
  skills       StaffSkill[]
  certifications StaffCertification[]
  workingHours StaffWorkingHour[]
  shifts       Shift[]
  leaveRequests LeaveRequest[]
  payRates     StaffPayRate[]
  commissionRules StaffCommissionRule[]
  targets      StaffTarget[]
  reviews      PerformanceReview[]
  attendance   AttendanceRecord[]
  documents    StaffDocument[]
}

enum EmploymentType { FULL_TIME PART_TIME CONTRACTOR }
enum StaffStatus { ACTIVE ON_LEAVE TERMINATED }
```

### Skills & Certifications

```prisma
model Skill {
  id             String   @id @default(uuid(7))
  organizationId String
  name           String
  category       String?
  createdAt      DateTime @default(now())

  organization Organization @relation(fields: [organizationId], references: [id])
  staff        StaffSkill[]

  @@unique([organizationId, name])
}

model StaffSkill {
  staffId     String
  skillId     String
  proficiency SkillProficiency @default(INTERMEDIATE)

  staff StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)
  skill Skill        @relation(fields: [skillId], references: [id], onDelete: Cascade)

  @@id([staffId, skillId])
}

enum SkillProficiency { BEGINNER INTERMEDIATE EXPERT }

model StaffCertification {
  id             String    @id @default(uuid(7))
  organizationId String
  staffId        String
  name           String
  issuingBody    String?
  credentialId   String?
  issuedAt       DateTime? @db.Date
  expiresAt      DateTime? @db.Date
  fileId         String?                            // optional proof, references Phase 1's File
  createdAt      DateTime  @default(now())

  staff StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)
}
```

`Skill` is the org-wide catalog (what Phase 4 services will later declare as a requirement);
`StaffSkill` is the assignment. Deleting a `Skill` cascades its assignments — a retired skill
shouldn't leave orphaned rows a UI has to filter around.

### Working Hours, Shifts, Breaks

```prisma
model StaffWorkingHour {
  id             String   @id @default(uuid(7))
  organizationId String
  staffId        String
  locationId     String
  dayOfWeek      Int                                // 0 = Sunday .. 6 = Saturday
  isOff          Boolean  @default(true)
  startTime      String?                            // "HH:mm", local to Location.timezone
  endTime        String?
  breakStart     String?
  breakEnd       String?

  staff    StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)
  location Location     @relation(fields: [locationId], references: [id], onDelete: Cascade)

  @@unique([staffId, locationId, dayOfWeek])
}

model Shift {
  id             String      @id @default(uuid(7))
  organizationId String
  staffId        String
  locationId     String
  date           DateTime    @db.Date
  startTime      String
  endTime        String
  breakStart     String?
  breakEnd       String?
  status         ShiftStatus @default(SCHEDULED)
  notes          String?
  createdAt      DateTime    @default(now())
  updatedAt      DateTime    @updatedAt

  staff    StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)
  location Location     @relation(fields: [locationId], references: [id], onDelete: Cascade)

  @@unique([staffId, date])                          // one shift per staff per day in Phase 3's model
  @@index([organizationId, date])
}

enum ShiftStatus { SCHEDULED COMPLETED CANCELLED NO_SHOW }
```

`StaffWorkingHour` is the recurring weekly _template_ (mirrors `Location.WorkingHour` from Phase
2, same shape, same "replace all 7 rows atomically" update pattern); `Shift` is a concrete,
datable instance a manager schedules — generated from the template or created ad hoc, independent
rows so covering someone's shift or a one-off schedule change never mutates the template. One
`Shift` per staff per day keeps Phase 3's scheduling model tractable; split-shift support (two
blocks in one day) is a Phase 6/7 booking-engine-adjacent upgrade, not blocked by this shape
(`breakStart`/`breakEnd` cover the common single-break case already).

### Leave Management

```prisma
model LeaveRequest {
  id              String      @id @default(uuid(7))
  organizationId  String
  staffId         String
  type            LeaveType
  startDate       DateTime    @db.Date
  endDate         DateTime    @db.Date
  reason          String?
  status          LeaveStatus @default(PENDING)
  reviewedByUserId String?
  reviewedAt      DateTime?
  createdAt       DateTime    @default(now())

  staff StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)

  @@index([organizationId, status])
}

enum LeaveType { VACATION SICK UNPAID OTHER }
enum LeaveStatus { PENDING APPROVED REJECTED CANCELLED }
```

### Payroll & Commission

```prisma
model StaffPayRate {
  id             String   @id @default(uuid(7))
  organizationId String
  staffId        String
  type           PayType
  amountMinor    Int                                // per-hour or per-year, integer minor units
  currency       String   @default("USD")
  effectiveFrom  DateTime @db.Date
  createdAt      DateTime @default(now())

  staff StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)

  @@index([staffId, effectiveFrom])
}

enum PayType { HOURLY SALARY }

model StaffCommissionRule {
  id             String   @id @default(uuid(7))
  organizationId String
  staffId        String
  name           String
  rateBps        Int                                // basis points, same discipline as Phase 2's TaxRate
  isDefault      Boolean  @default(false)
  isActive       Boolean  @default(true)
  createdAt      DateTime @default(now())

  staff StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)
}
```

Pay rate is a history, not a single mutable row — `effectiveFrom`-dated inserts, never updated in
place, so "what did this person earn per hour in March" stays answerable after a raise. Commission
is a flat percentage in Phase 3 (`rateBps`, mirroring Phase 2's `TaxRate`); per-service commission
overrides are a Phase 4 (services exist) / Phase 8 (checkout applies it) concern layered on later —
`isDefault` marks the rate that applies absent a more specific rule. Tips are not a separate model
in Phase 3: there is nothing to allocate tips _from_ until Phase 8's checkout exists; the one
Phase-3-relevant fact — whether a staff member participates in tip pooling — is a boolean this doc
punts to `StaffProfile` only if a real need appears, not speculatively added now.

### Targets & Performance

```prisma
model StaffTarget {
  id             String       @id @default(uuid(7))
  organizationId String
  staffId        String
  metric         TargetMetric
  periodStart    DateTime     @db.Date
  periodEnd      DateTime     @db.Date
  targetValue    Int                                // revenue in minor units, or a raw count for BOOKINGS
  createdAt      DateTime     @default(now())

  staff StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)
}

enum TargetMetric { REVENUE BOOKINGS }

model PerformanceReview {
  id               String   @id @default(uuid(7))
  organizationId   String
  staffId          String
  reviewedByUserId String
  periodStart      DateTime @db.Date
  periodEnd        DateTime @db.Date
  rating           Int                               // 1-5
  notes            String?
  createdAt        DateTime @default(now())

  staff StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)
}
```

A target is a number a manager sets, not a computed progress bar — actual attainment requires
Phase 6 (bookings) and Phase 8 (revenue), which don't exist yet. Storing the target now means
Phase 11 (Analytics) only has to _read_ `StaffTarget` and compute attainment, not design the
target-setting UX under its own deadline.

### Attendance

```prisma
model AttendanceRecord {
  id             String            @id @default(uuid(7))
  organizationId String
  staffId        String
  date           DateTime          @db.Date
  status         AttendanceStatus  @default(PRESENT)
  clockInAt      DateTime?
  clockOutAt     DateTime?
  notes          String?
  createdAt      DateTime          @default(now())

  staff StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)

  @@unique([staffId, date])
}

enum AttendanceStatus { PRESENT ABSENT LATE HALF_DAY }
```

Self-serve clock-in/out (`clockInAt`/`clockOutAt` set by the staff member's own action) or a
manager's manual entry (`status` set directly, e.g. marking someone `ABSENT` after the fact) — one
row per staff per day either way, upserted rather than accumulated, matching how a physical time
clock behaves.

### Documents

```prisma
model StaffDocument {
  id             String    @id @default(uuid(7))
  organizationId String
  staffId        String
  fileId         String
  documentType   String                             // "contract" | "id" | "certification_proof" | ...
  expiresAt      DateTime? @db.Date
  createdAt      DateTime  @default(now())

  staff StaffProfile @relation(fields: [staffId], references: [id], onDelete: Cascade)
  file  File         @relation(fields: [fileId], references: [id])
}
```

Reuses Phase 1's `File`/upload flow (signed-URL upload, content-sniff on confirm) — Phase 3 adds
only the join between a staff member and an already-uploaded file, not a second upload pipeline.

Every tenant-scoped model above gets the same strict `appos_tenant_isolation` RLS policy as Phase
1/2 (no legitimate cross-tenant read path for any of it).

## 2. Permission Registry

New keys added to `src/lib/permissions.ts`:

```
staff:view, staff:create, staff:update, staff:delete
skills:view, skills:manage
scheduling:view, scheduling:manage
leave:view, leave:request, leave:approve
payroll:view, payroll:manage
performance:view, performance:manage
attendance:view, attendance:manage, attendance:clock_self
```

### Default role matrix (additions)

| Permission                 | Owner | Admin | Manager | Staff                                       |
| -------------------------- | ----- | ----- | ------- | ------------------------------------------- |
| staff:view                 | ✅    | ✅    | ✅      | ✅ (self-limited in UI, not RLS — see §4.1) |
| staff:create/update/delete | ✅    | ✅    | –       | –                                           |
| skills:view                | ✅    | ✅    | ✅      | ✅                                          |
| skills:manage              | ✅    | ✅    | –       | –                                           |
| scheduling:view            | ✅    | ✅    | ✅      | ✅                                          |
| scheduling:manage          | ✅    | ✅    | ✅      | –                                           |
| leave:view                 | ✅    | ✅    | ✅      | –                                           |
| leave:request              | ✅    | ✅    | ✅      | ✅                                          |
| leave:approve              | ✅    | ✅    | ✅      | –                                           |
| payroll:view               | ✅    | ✅    | –       | –                                           |
| payroll:manage             | ✅    | ✅    | –       | –                                           |
| performance:view           | ✅    | ✅    | ✅      | –                                           |
| performance:manage         | ✅    | ✅    | ✅      | –                                           |
| attendance:view            | ✅    | ✅    | ✅      | –                                           |
| attendance:manage          | ✅    | ✅    | ✅      | –                                           |
| attendance:clock_self      | ✅    | ✅    | ✅      | ✅                                          |

Payroll is Owner/Admin only (compensation data is the most sensitive thing in this phase, same
tier as Phase 1's `billing:manage`). `leave:request` and `attendance:clock_self` are granted to
every role, including Staff, on the same self-service principle as Phase 1's `files:upload` —
everyone can act on their own record; only Manager+ can approve/view others'.

## 3. API Surface (tRPC routers)

| Router        | Procedure                                                                                        | Type                                                                   | Notes                                                             |
| ------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `staff`       | `list` / `get`                                                                                   | `permissionProcedure("staff:view")`                                    | includes member/user/role, skills, active certs                   |
|               | `create`                                                                                         | `permissionProcedure("staff:create")`                                  | wraps an existing `OrganizationMember` with a profile             |
|               | `update` / `delete`                                                                              | `permissionProcedure("staff:update"/"staff:delete")`                   | delete is a status change to `TERMINATED`, not a row delete       |
|               | `assignSkill` / `unassignSkill`                                                                  | `permissionProcedure("staff:update")`                                  |                                                                   |
|               | `addCertification` / `removeCertification`                                                       | `permissionProcedure("staff:update")`                                  |                                                                   |
|               | `addDocument` / `removeDocument`                                                                 | `permissionProcedure("staff:update")`                                  | takes an already-`READY` `File.id` from Phase 1's upload flow     |
| `skills`      | `list` / `create` / `update` / `delete`                                                          | `permissionProcedure("skills:view"/"skills:manage")`                   |                                                                   |
| `scheduling`  | `getWorkingHours` / `updateWorkingHours`                                                         | `permissionProcedure("scheduling:view"/"manage")`                      | same replace-all-7-rows pattern as Phase 2 locations              |
|               | `listShifts` / `createShift` / `updateShift` / `deleteShift`                                     | `permissionProcedure("scheduling:view"/"manage")`                      | `listShifts` filterable by date range + location/staff            |
| `leave`       | `list`                                                                                           | `permissionProcedure("leave:view")`                                    | Manager+ sees all; a Staff caller only ever sees their own (§4.4) |
|               | `request`                                                                                        | `permissionProcedure("leave:request")`                                 |                                                                   |
|               | `approve` / `reject` / `cancel`                                                                  | `permissionProcedure("leave:approve")` / self-cancel for the requester |                                                                   |
| `payroll`     | `listPayRates` / `setPayRate`                                                                    | `permissionProcedure("payroll:view"/"manage")`                         | `setPayRate` inserts, never updates in place                      |
|               | `listCommissionRules` / `createCommissionRule` / `updateCommissionRule` / `deleteCommissionRule` | `permissionProcedure("payroll:view"/"manage")`                         |                                                                   |
| `performance` | `listTargets` / `setTarget` / `deleteTarget`                                                     | `permissionProcedure("performance:view"/"manage")`                     |                                                                   |
|               | `listReviews` / `addReview`                                                                      | `permissionProcedure("performance:view"/"manage")`                     |                                                                   |
| `attendance`  | `list`                                                                                           | `permissionProcedure("attendance:view")`                               |                                                                   |
|               | `clockIn` / `clockOut`                                                                           | `permissionProcedure("attendance:clock_self")`                         | acts on the caller's own `StaffProfile` only                      |
|               | `setStatus`                                                                                      | `permissionProcedure("attendance:manage")`                             | manual entry/correction                                           |

## 4. Feature Design Detail

### 4.1 Staff Directory

**Business goal**: turn an `OrganizationMember` (an access-control concept) into an employee
record a manager can actually run a business with — job title, skills, schedule, pay, all in one
place.

**Key edge cases**:

- `staff.create` requires an existing, `ACTIVE` `OrganizationMember` in the same org and rejects
  if that member already has a profile (`memberId` is unique) — a staff profile is opt-in per
  member, not automatic on invite-accept, since Phase 1 orgs include non-staff roles (e.g. a
  bookkeeping-only Admin).
- `staff.delete` sets `status: TERMINATED` and `terminationDate: now()` rather than deleting the
  row — every other Phase 3 table (shifts, pay history, reviews) foreign-keys to `StaffProfile.id`,
  and payroll/attendance history is a record that must survive a termination, not disappear with
  it.
- The permission matrix grants `staff:view` broadly (including Staff) because a team directory
  with names/titles/skills is normal, low-sensitivity information (same tier as Phase 1's
  `members:view`); the UI, not RLS, is what would narrow a Staff caller's own-record view if a
  future privacy requirement demanded it — Phase 3 doesn't invent a narrower policy speculatively.

### 4.2 Skills & Certifications

**Business goal**: let a business capture "who can do what" once, so Phase 4 (service skill
requirements) and Phase 6 (smart scheduling by skill) have real data to match against instead of
starting from zero.

**Key edge cases**: certifications carry an optional `expiresAt` with no automated
notification in Phase 3 (Phase 1's notification framework is the mechanism a later phase would
wire an "expiring soon" reminder through — not built speculatively here); `fileId` on a
certification is optional because not every business scans proof documents, and when present it's
validated the same way Phase 1's `files.confirmUpload` already validates any file (no new
validation path).

### 4.3 Working Hours, Shifts & Breaks

**Business goal**: give a manager a simple weekly template per staff member (like Phase 2's
location hours) plus the ability to schedule/adjust specific days without touching the template.

**Key edge cases**: `updateWorkingHours` replaces all 7 rows atomically, identical reasoning to
Phase 2 §4.2 (a week schedule is one coherent unit); creating a `Shift` does not require a matching
`StaffWorkingHour` row to exist first — a manager can schedule someone on their day off (covering a
shift, a one-off event) and Phase 3 doesn't block that judgment call; `Shift.locationId` is
independently validated against the org the same way Phase 2's `assertLocationInOrg` guards
resource creation (reused directly, not reimplemented).

### 4.4 Leave Management

**Business goal**: a staff member requests time off without a hallway conversation; a manager
approves/rejects with the request itself as the audit trail.

**Key edge cases**: `leave.list` for a caller holding only `leave:request` (Staff, no
`leave:view`) is narrowed to `staffId` matching their own `StaffProfile` — enforced in the service,
not by two different permission-gated procedures, so the same query shape serves both a manager's
"all requests" view and a staff member's "my requests" view; approving a request that overlaps an
already-`APPROVED` request for the same staff member is allowed (Phase 3 doesn't model leave
balances or block double-booking time off — a business's actual PTO policy varies too much to hard
-code one).

### 4.5 Payroll & Commission

**Business goal**: capture what a business has already decided about how it pays people, so Phase
3 ships something real (configuration a future payroll run reads) without scope-creeping into
building a payroll processor.

**Key edge cases**: `setPayRate` always inserts a new row (`effectiveFrom`-dated), even when
"updating" a rate — the previous rate isn't deleted, `payroll.listPayRates` returns the full
history ordered by `effectiveFrom` descending, and "current rate" is simply the most recent row
with `effectiveFrom <= today`; exactly one `StaffCommissionRule` may have `isDefault: true` per
staff member, enforced the same app-side transaction pattern as Phase 2's `TaxRate.isDefault`.

### 4.6 Targets & Performance

**Business goal**: let a manager set a number and write a review without waiting for Phase 11's
analytics engine to exist — the target/review _records_ are useful on their own (a manager can see
what they told someone their target was), and become richer once later phases can compute
attainment against them.

**Key edge cases**: `PerformanceReview.rating` is a plain 1-5 integer with no computed rubric —
Phase 3 doesn't invent a scoring methodology a real business hasn't asked for; multiple reviews can
exist for overlapping periods (a mid-quarter check-in and a formal quarterly review both being
real, legitimate records) — no uniqueness constraint blocks that.

### 4.7 Attendance

**Business goal**: a lightweight, self-serve "I'm here" / "I'm leaving" record plus a manager's
ability to correct it after the fact — not a full time-and-attendance system with geofencing or
biometrics.

**Key edge cases**: `clockIn`/`clockOut` upsert the day's single `AttendanceRecord` (unique on
`staffId`+`date`) — a caller can only ever act on the `StaffProfile` tied to their own
`OrganizationMember`, resolved server-side from the session, never accepted as client input, so one
staff member can never clock in on another's behalf; `clockOut` before a `clockIn` exists on the
same day is rejected with a clear error rather than silently creating a record with only a
clock-out time.

## 5. UI Surfaces

| Surface                         | Loading        | Empty                                                  | Error                                       | Notes                                                              |
| ------------------------------- | -------------- | ------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------ |
| Staff directory                 | Skeleton grid  | "Add your first staff member" CTA                      | Row-level error toast                       | Filter by status; card shows title, skills, employment type        |
| Staff profile detail            | Skeleton form  | –                                                      | Inline field validation                     | Tabs: Profile, Skills, Certifications, Documents, Pay, Performance |
| Scheduling (hours + shifts)     | Skeleton grid  | "No shifts scheduled this week"                        | Inline validation (end after start, etc.)   | Week view, one row per staff member                                |
| Leave requests                  | Skeleton table | "No leave requests" / "You haven't requested time off" | Inline validation; disabled-approve tooltip | Two views depending on `leave:view` vs `leave:request`-only        |
| Payroll (pay rate + commission) | Skeleton table | "No pay rate set" CTA                                  | Inline validation                           | Rate history shown newest-first, read-only past rows               |
| Performance (targets + reviews) | Skeleton table | "No targets set" / "No reviews yet"                    | Inline validation                           | Simple list, not a chart — no data to chart until later phases     |
| Attendance                      | Skeleton table | "No attendance recorded yet"                           | Clock-out-before-clock-in inline error      | Big Clock in/out buttons for self-service; table for managers      |

All surfaces follow `ARCHITECTURE.md §13`/§14 — same tokens, accessibility, mobile-first
conventions as Phase 1/2, no new patterns introduced.

## 6. Analytics Events

`staff_created`, `staff_terminated`, `skill_assigned`, `certification_added`,
`working_hours_updated`, `shift_created`, `shift_updated`, `leave_requested`, `leave_approved`,
`leave_rejected`, `pay_rate_set`, `commission_rule_created`, `target_set`, `review_added`,
`clocked_in`, `clocked_out`. Same carrying convention as Phase 1/2.

## 7. Testing Plan

- **Unit**: pay-rate "current rate" resolution (most recent `effectiveFrom <= today`), commission
  default-uniqueness helper, clock-out-without-clock-in rejection.
- **Integration** (real Prisma + RLS): staff profile creation from a member; termination
  soft-delete and its effect on visibility in `staff.list`; working-hours atomic replace; leave
  request → approve flow with the requester-scoped `leave:request`-only view; pay-rate history
  ordering; commission default-uniqueness; attendance clock-in/out upsert and the
  clock-out-before-clock-in rejection; cross-tenant isolation for every new table (dual app-layer +
  raw-RLS assertion, same as Phase 1 §7 / Phase 2 §7).
- **E2E**: not added this phase (Phase 1/2's Playwright spec already covers the
  register→org→team journey these features sit behind); Phase 3's browser verification is a
  scripted smoke pass, documented in the session, not a new checked-in spec — revisit once Phase 4
  gives staff scheduling something real to book against.

## 8. Definition of Done (this phase)

Every item in `docs/roadmap.md`'s Definition of Done, applied concretely: UI + API + DB +
permissions + validation implemented for every router in §3; audit events on every mutation
(reusing Phase 1's `recordAudit`); loading/empty/error states per §5 built, not placeholder; unit +
integration tests per §7 passing; this document kept in sync with the implementation if either
drifts during build.
