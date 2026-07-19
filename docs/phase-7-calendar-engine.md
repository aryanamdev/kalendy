# Phase 7: Calendar Engine

Design reference: docs/roadmap.md PHASE 7, docs/ARCHITECTURE.md, docs/phase-6-booking-engine.md (this phase is the calendar UI that Phase 6 explicitly deferred — same `Appointment`/`AppointmentService` data model, no new booking logic).

## 0. Scope mapping and non-goals

The roadmap's 15 bullets collapse into fewer real surfaces once the overlap is named:

- **Day View / Staff View / Timeline View** are the same visualization — a time axis against resource columns, for one day. Built once as `<CalendarGrid mode="day" groupBy="staff">`.
- **Week View** is the same grid with days as columns instead of a time axis (one row per staff, one column per day) — `<CalendarGrid mode="week">`.
- **Room View / Resource View** are `groupBy="room"` on the same day grid, not separate screens. Scoped to **rooms only**, matching Phase 6's own conflict-detection scope (equipment was an explicit Phase 6 non-goal — it stays one here too, for the same reason: nothing tracks individual equipment units as bookable).
- **Month View** is a lighter-weight grid (day cells, not a time axis) showing count + an occupancy-heatmap tint per day.

Non-goals:

- **Equipment-level scheduling.** Same reasoning as Phase 6 — not modeled as a bookable resource anywhere yet.
- **Multi-item drag** (dragging a multi-select group together). Multi-select here scopes to bulk actions (cancel), not bulk drag — dragging still operates one block at a time. A real, bounded feature now; bulk-drag is a natural fast-follow once single-drag is proven.
- **Recurring-series-aware drag/resize.** Dragging one occurrence of a recurring series moves only that occurrence (identical to Phase 6's reschedule, which already never touches sibling occurrences). "Move the whole series" already exists as Phase 6's `cancelSeries`-shaped bulk action pattern but for time-shifting the series is out of scope here — no roadmap bullet asks for it.
- **A calendar library dependency.** ARCHITECTURE.md's UI posture is "we own the component source, not a black-box library." The grid, drag, and resize are native (pointer events + CSS grid), not `react-big-calendar`/`FullCalendar` — this app's interaction needs (snap-to-slot, conflict-aware drop, resource columns keyed to real staff/room data) are specific enough that a generic calendar library would fight the data model as much as it'd save.

## 1. Data Model

### CalendarSavedView

The only new table this phase needs — everything else renders from Phase 6's `Appointment`/`AppointmentService`.

- `organizationId`, `userId` (personal, not shared — a saved view is "how I like to look at the calendar," per-user like a bookmark).
- `name`.
- `viewMode`: `DAY` / `WEEK` / `MONTH`.
- `groupBy`: `STAFF` / `ROOM`.
- `filters` (`Json?`): `{ staffIds?, roomIds?, serviceIds?, statuses? }` — same shape the calendar page's own filter bar produces, so a saved view is just a persisted copy of the current filter state.

## 2. API Surface (extends the `appointments` router; adds `calendarViews`)

| Procedure                          | Permission                                    | Purpose                                                                                                                                                                                  |
| ---------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `appointments.listRange`           | `appointments:view`                           | Appointments in a date range, with staff/room/service/status filters — powers Day/Week/Month.                                                                                            |
| `appointments.moveService`         | `appointments:update`                         | Drag-and-drop: change one `AppointmentService`'s `staffId`/`roomId`/`startAt`. Conflict-checked the same way as Phase 6's `reschedule` (EXCLUDE constraint is still the real guarantee). |
| `appointments.resizeService`       | `appointments:update`                         | Resize: change one `AppointmentService`'s `endAt` (duration), conflict-checked the same way.                                                                                             |
| `appointments.bulkCancel`          | `appointments:cancel:any`                     | Multi-select → cancel N appointments in one call, one audit entry summarizing the batch.                                                                                                 |
| `appointments.occupancy`           | `appointments:view`                           | Per-day booked-vs-available staff-hours ratio for a date range — feeds the Month view's heatmap tint.                                                                                    |
| `appointments.revenueSummary`      | `appointments:view`                           | Sum of non-cancelled `AppointmentService.priceMinor` for a date range — feeds the revenue overlay.                                                                                       |
| `calendarViews.list/create/delete` | `appointments:view` / `calendar_views:manage` | Saved views are personal (`userId`-scoped), so listing only needs the view permission; creating/deleting one's own view needs `calendar_views:manage`.                                   |

## 3. Permission Registry

| Key                     | Covers                                  |
| ----------------------- | --------------------------------------- |
| `calendar_views:manage` | Create or delete a saved calendar view. |

Default matrix: Owner/Admin/Manager/Staff all get it — a saved view is a personal preference, not a privileged action (matches how any authenticated member can already save their own filter state in spirit; the permission exists mainly for registry completeness/consistency with every other mutation in this codebase being permission-gated, not because it needs restricting).

## 4. Interaction Design

- **Grid layout**: CSS Grid, time rows at the location's working-hours granularity (15-minute rows, same step Phase 6's availability engine already uses), resource columns from the active `groupBy`. Appointment blocks are absolutely positioned within the grid by `startAt`/`endAt`, exactly like Phase 6's availability slots are computed — same minutes-since-open arithmetic, reused.
- **Drag**: native HTML5 drag-and-drop (`draggable`, `onDragStart`/`onDrop`) on the appointment block; drop target is a grid cell carrying `{ staffId or roomId, startAt }` in its `data-*` attributes. On drop, calls `moveService`; a `CONFLICT` error (same EXCLUDE-constraint-backed rejection as Phase 6) snaps the block back and shows the same "no longer available" message.
- **Resize**: a pointer-drag handle on the block's bottom edge, snapping to 15-minute increments as the pointer moves, committing via `resizeService` on pointer-up (not on every intermediate move — one mutation per resize gesture).
- **Multi-select**: click toggles selection, shift-click selects a range within the same column, cmd/ctrl-click toggles individually. A floating action bar appears when ≥1 block is selected, offering "Cancel N."
- **Keyboard shortcuts**: `←`/`→` previous/next period, `T` jump to today, `N` open the booking wizard, `Escape` clears selection/closes dialogs. Scoped to when no input/textarea/select has focus, so typing in a filter box doesn't trigger navigation.
- **Filters**: staff/room/service/status multi-select, applied client-side to what `listRange` already scoped server-side by date — the server call re-fires on filter change (not a client-only filter over an unbounded fetch).
- **Occupancy heatmap**: Month view day cells get a background tint interpolated from the `occupancy` query's per-day ratio (0% = no tint, 100% = full accent tint) — reuses DESIGN.md's Deep Sage as the single accent, varying only opacity, not introducing a second hue (per DESIGN.md's One Accent Rule).
- **Revenue overlay**: a compact summary strip above the grid (Day/Week only) showing the period's booked revenue from `revenueSummary`.

## 5. Testing Plan

Integration tests: `listRange` filtering, `moveService`/`resizeService` conflict rejection (same EXCLUDE-constraint proof pattern as Phase 6), `bulkCancel`, `occupancy`/`revenueSummary` arithmetic, saved-view CRUD, cross-tenant isolation. Live Playwright smoke test: switch view modes, drag an appointment to a new time, resize one, multi-select and bulk-cancel, save and reload a view, verify keyboard navigation moves the date.

## 6. Definition of Done

Schema + RLS migration, `calendar_views:manage` permission wired, API surface in §2, Day/Week/Month grid UI with drag/resize/multi-select/filters/saved-views/keyboard-shortcuts/heatmap/revenue-overlay, integration tests green, live smoke test passed, clean typecheck/lint/build.
