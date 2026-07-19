# Phase 6: Booking Engine

Design reference: docs/roadmap.md PHASE 6 ("Booking Engine — design before implementation"), docs/ARCHITECTURE.md.

## 0. Non-goals

- **Calendar UI (day/week/month/staff/room views, drag-and-drop, resize, multi-select, heatmaps).** Roadmap PHASE 7 ("Calendar Engine") owns the rich visual scheduling surface explicitly. This phase ships the data model, the availability engine, and enough UI (a day list + a booking wizard) to actually create, move, and cancel appointments — Phase 7 replaces the day-list with the real calendar without touching the API underneath it.
- **Public, unauthenticated customer-facing booking widget.** Every screen in this app so far sits behind authentication (see PRODUCT.md's Users section). This phase's booking wizard is a staff-facing tool — front desk books on behalf of a customer. The public booking portal (which Phase 2's `OnlineBookingSetting` already has a config surface for) is a separable follow-up: it needs its own unauthenticated route group, spam/rate-limit posture, and a no-login customer identity flow that don't belong bolted onto this phase.
- **Real payment collection for deposits, and refund execution.** Roadmap PHASE 8 ("Payments & POS") owns checkout, split payments, and refunds. This phase models a deposit _requirement_ on a service/appointment (amount, status) so Phase 8 can wire a real Stripe PaymentIntent against it without a schema change, but nothing in this phase actually moves money — `depositStatus: PAID` is a staff-recorded fact today ("customer paid me the deposit"), not a payment integration.
- **AI-driven "smart scheduling."** Roadmap PHASE 12 ("AI Layer") owns `AI Scheduling` and `AI Waitlist` explicitly. This phase's availability engine is a correct, deterministic, rules-based slot finder (working hours ∩ leave ∩ existing bookings ∩ buffers ∩ skill requirements) — the substrate Phase 12's AI ranks and re-orders, not a replacement for it.
- **Equipment-level conflict detection.** Phase 4 modeled `ServiceEquipmentRequirement`, but nothing in the roadmap's Phase 6/7 bullets calls for tracking individual equipment units as bookable resources the way staff and rooms are. Conflict detection here covers **staff** and **room** only — the two cases that cause a real double-booking incident. Equipment scheduling is a fast-follow if usage shows it's needed.

## 1. Data Model

### Appointment

The core booking record — one visit, one customer, one or more services.

- `organizationId`, `locationId`, `customerId`.
- `status`: `SCHEDULED` → `CONFIRMED` → `CHECKED_IN` → `COMPLETED`, or `CANCELLED` / `NO_SHOW` off the happy path.
- `startAt`, `endAt` (`DateTime`, UTC) — derived from the sum of its `AppointmentService` rows at creation time, not recomputed live; a later service-list edit recomputes and re-validates for conflicts.
- `source`: `STAFF_BOOKED` / `WALK_IN` / `ONLINE`. `ONLINE` is unused until the public portal (non-goal above) ships — kept in the enum now because it's this phase's own roadmap bullet ("Walk-ins"), not a speculative future value.
- `checkedInAt`, `checkedOutAt`, `cancelledAt`, `cancelledReason`, `cancelledByUserId`, `createdByUserId`.
- `recurrenceGroupId` (nullable UUID) + `recurrenceLabel` (e.g. "Weekly × 8") — see Recurring bookings below.
- `depositRequiredMinor`, `depositStatus` (`NONE` / `REQUIRED` / `PAID`) — see Non-goals.
- `waitlistEntryId` (nullable) — set when an appointment is created by promoting a waitlist entry.
- `notes`.

### AppointmentService

Line items — an appointment can book multiple services (possibly with different staff each), matching how a real salon visit works ("cut with Alex, color with Jordan").

- `appointmentId`, `serviceId`, `priceOptionId?` (Phase 4 variant, if used), `staffId`.
- `durationMinutes`, `priceMinor` — **snapshotted** at booking time (Service pricing/duration can change later without silently rewriting historical or already-scheduled appointments — same snapshot discipline as `PackageItem`/`ServicePriceOption`).
- `roomId?` — room assignment for this specific service line, if the service requires one.
- `startAt`, `endAt` — each service line has its own sub-range within the appointment's overall span, so multi-service appointments with different staff can run partially in parallel or sequentially; the parent `Appointment.startAt/endAt` is the min/max across its lines.
- `sortOrder`.

### AppointmentServiceAddOn

- `appointmentServiceId`, `addOnId`, `priceMinor` (snapshotted).

### WaitlistEntry

- `organizationId`, `locationId`, `customerId`, `serviceId`, `staffId?` (null = any qualified staff).
- `preferredStartAfter`, `preferredStartBefore` — the window the customer is willing to be slotted into.
- `status`: `WAITING` / `NOTIFIED` / `BOOKED` / `EXPIRED` / `CANCELLED`.
- Promotion (`WAITING` → an `Appointment`) is a manual staff action for this phase — matching Non-goals' AI-Waitlist deferral, not an automatic background matcher yet.

### Conflict detection: database-enforced, not just app-layer

Every prior phase's invariants (uniqueness, atomic replace) are enforced at the app layer with an integration test proving it. Double-booking a staff member or a room is different: it's a **concurrency** problem (two simultaneous booking requests for the same slot), and an app-layer check-then-insert has a race window no amount of testing closes. Postgres has a purpose-built primitive for this: an `EXCLUDE` constraint over a `tsrange` (this codebase stores `DateTime` as naive `TIMESTAMP` with no time zone throughout — UTC by convention at the app layer — so `tsrange`, not `tstzrange`, matches the actual column type and stays `IMMUTABLE`), using the `btree_gist` extension (already available — same extension family as `pg_trgm`, added via a migration the same way RLS policies are). This is on top of, not instead of, the app-layer availability check — the app-layer check gives a clean error message before attempting the write; the constraint is what actually guarantees correctness under concurrent requests, the same "belt and suspenders" posture ARCHITECTURE.md already uses for tenant isolation.

- `AppointmentService` gets an `EXCLUDE USING gist (staffId WITH =, tstzrange(startAt, endAt) WITH &&) WHERE (status not in cancelled)` — no two non-cancelled service lines for the same staff can overlap in time.
- A second `EXCLUDE` on `roomId` (nullable-safe — Postgres `EXCLUDE` simply never conflicts against `NULL`) covers room double-booking the same way.

## 2. Availability Engine

A pure function, `computeAvailableSlots`, over already-fetched inputs (no DB calls inside it, so it's unit-testable without a database):

```
computeAvailableSlots({
  date, durationMinutes, stepMinutes,
  locationWorkingHours,   // WorkingHour for that dayOfWeek
  staffWorkingHours,      // Shift for that date if one exists, else StaffWorkingHour for that dayOfWeek
  staffLeave,             // APPROVED LeaveRequest rows overlapping the date
  existingAppointmentServices, // this staff's booked ranges that day, expanded by service buffers
  bufferBeforeMinutes, bufferAfterMinutes,
}) => TimeRange[]
```

Algorithm: intersect location-open ∩ staff-working ∩ ¬staff-leave into a set of open windows for the day, then walk each window in `stepMinutes` increments (default 15) proposing `[t, t + durationMinutes]`, keeping a candidate only if `[t - bufferBefore, t + durationMinutes + bufferAfter]` doesn't overlap any existing booked range.

**Shift overrides `StaffWorkingHour`.** If a `Shift` row exists for the staff on the target date, it is the source of truth for that day (an actual assigned shift can differ from the recurring weekly pattern — covering a colleague, a day off outside the usual pattern). Falls back to the recurring `StaffWorkingHour` for that day-of-week when no `Shift` row exists.

**"Any qualified staff."** When the caller doesn't pin a `staffId`, the service router resolves the candidate staff list first — `StaffSkill` rows matching the service's `ServiceSkillRequirement`s (Phase 4), intersected with staff assigned to the requested location — then runs `computeAvailableSlots` once per candidate and returns a per-staff slot list. The caller (booking wizard) picks a staff+slot pair; there is no ranking/preference logic here (that's Phase 12's AI Scheduling).

## 3. Recurring Bookings

Materialized, not virtual: creating a recurring appointment writes N real `Appointment` rows up front (weekly/biweekly/monthly, a fixed count or until-date, capped at 52 occurrences to keep this a bounded, synchronous operation), sharing one `recurrenceGroupId`. Each row is independently reschedulable/cancelable after creation — canceling "the series" is a bulk action over rows sharing that `recurrenceGroupId` with `status = SCHEDULED`, not a special recurrence-rule engine re-expanding on every read. This is the same trade-off Google Calendar and most booking software make for simplicity over unbounded/infinite recurrence.

## 4. Permission Registry

| Key                       | Covers                                                                                       |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| `appointments:view`       | See the day list / booking details for the location(s) the role can access.                  |
| `appointments:create`     | Book a new appointment (including recurring series and walk-ins).                            |
| `appointments:update`     | Reschedule, edit services, record check-in/check-out.                                        |
| `appointments:cancel:own` | Cancel an appointment where the caller is one of the assigned `AppointmentService.staffId`s. |
| `appointments:cancel:any` | Cancel any appointment regardless of assigned staff.                                         |
| `waitlist:view`           | See the waitlist.                                                                            |
| `waitlist:manage`         | Add/promote/cancel waitlist entries.                                                         |

`appointments:cancel:own` vs. `:any` mirrors `attendance:clock_self` vs. `attendance:manage` from Phase 3 — self-scoped for Staff, unrestricted for Manager+.

### Default role matrix (additions)

- **Owner / Admin**: all.
- **Manager**: `appointments:view/create/update`, `appointments:cancel:any`, `waitlist:view/manage`.
- **Staff**: `appointments:view/create/update`, `appointments:cancel:own`, `waitlist:view`.

## 5. API Surface (tRPC router: `appointments`, `waitlist`)

| Procedure                                      | Permission                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------------------- |
| `appointments.getAvailability`                 | `appointments:view`                                                              |
| `appointments.list` (by location + date range) | `appointments:view`                                                              |
| `appointments.get`                             | `appointments:view`                                                              |
| `appointments.create` (single or recurring)    | `appointments:create`                                                            |
| `appointments.reschedule`                      | `appointments:update`                                                            |
| `appointments.checkIn` / `checkOut`            | `appointments:update`                                                            |
| `appointments.cancel`                          | `appointments:cancel:own` or `:any` (service layer checks assignment for `:own`) |
| `appointments.cancelSeries`                    | same as `cancel`, applied per-row                                                |
| `waitlist.list`                                | `waitlist:view`                                                                  |
| `waitlist.add`                                 | `waitlist:manage`                                                                |
| `waitlist.promote` (→ creates an Appointment)  | `waitlist:manage` + `appointments:create`                                        |
| `waitlist.remove`                              | `waitlist:manage`                                                                |

## 6. UI Surfaces

- `/appointments` — a day list (not a calendar — see Non-goals) grouped by staff, for the primary/selected location; "Book appointment" opens the wizard. (Named distinctly from Phase 3's existing `/scheduling`, which is staff shift/working-hours scheduling — a different concept.)
- Booking wizard (dialog, multi-step): customer (search existing / quick-create) → service(s) + staff → availability slots → confirm (+ recurrence option, + walk-in toggle).
- Appointment detail (sheet/dialog): status, services, check-in/out actions, reschedule, cancel.
- `/waitlist` — list + add entry + promote-to-appointment action.
- Customer profile Timeline tab (Phase 5) now includes real appointment events — the `getTimeline` non-goal from phase-5-customer-crm.md is resolved here by adding one more `Promise.all` branch, same pattern as every other event source already there.

## 7. Testing Plan

Integration tests: availability engine (pure-function unit tests covering working-hours ∩ leave ∩ buffers ∩ existing-bookings edge cases), conflict detection (two concurrent booking attempts for the same staff/slot — proving the `EXCLUDE` constraint, not just the app-layer check, rejects the second), recurring-series creation and series-cancel, check-in/check-out lifecycle, cross-tenant isolation. Plus a live Playwright smoke test through: book → reschedule → check-in → check-out, and a second run through: book → cancel, and a waitlist add → promote.

## 8. Definition of Done (this phase)

Schema + RLS migration + `EXCLUDE` constraints, permissions wired, `appointments`/`waitlist` routers covering §5, UI surfaces in §6, Phase 5 timeline wired to real appointments, integration tests green (including the concurrency test), live smoke test passed, clean typecheck/lint/build.
