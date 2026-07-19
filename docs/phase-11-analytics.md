# Phase 11: Analytics

Design reference: docs/roadmap.md PHASE 11. This phase adds no new domain models — every number it reports is an aggregation over data already written by Phases 5–10 (`Order`/`OrderLineItem`/`OrderPayment` for revenue and payments, `AppointmentService` for occupancy and staff/service performance, `StockMovement`/`ProductStock` for inventory value, `Customer` for growth).

## 0. Scope mapping and non-goals

- **Revenue / Customers / Services / Staff / Payments / Inventory / Profit / Growth** are one `analytics` router's worth of aggregation queries over a date range, not seven separate features. Each is a read-only report: revenue by day, top services, top staff, payment-method mix, stock value + low-stock count, gross profit (revenue minus product COGS), period-over-period growth.
- **Occupancy** already exists (`appointments.occupancy`, Phase 7) — the dashboard reuses it rather than re-deriving the same number a second way.
- **Profit** is scoped to _gross_ profit — revenue minus the cost of `PRODUCT` line items sold (real `Product.costMinor` data, Phase 9) and consumed-in-service products. Labor cost isn't modeled anywhere in this app (no per-staff hourly-cost field), so a true net-profit figure that accounts for labor is a **non-goal** — reporting a number the data can't actually support would be worse than not reporting it.
- **Forecasting** reuses the same naive-linear-projection heuristic already established for inventory forecasting (Phase 9 §0): trailing 30-day daily average revenue projected forward. Same honest ceiling, same reasoning — not a real time-series model.
- **AI Insights** are explicitly deferred to Phase 12 (AI Layer) — that phase is where LLM-generated narrative summaries belong; this phase's job is making sure the underlying numbers exist and are queryable, which is what Phase 12's insights will actually be built on top of.
- **Custom Reports** are scoped to a fixed set of canonical reports (the ones listed above) with a shared date-range filter, not a drag-and-drop report builder — that's a materially separate, much larger feature (arbitrary metric/dimension picking, saved report definitions) than what this phase's roadmap line justifies building from scratch.
- **Dashboards** are one `/analytics` page: summary cards + simple bar visualizations, built with plain CSS (matching this codebase's established "we own simple UI, not a black-box library" posture — see phase-7-calendar-engine.md §0 on the same reasoning for not pulling in a calendar library) rather than adding a charting dependency for what a handful of styled `<div>`s already do.
- **Exports** are real CSV downloads (client-side blob generation) of whichever report is currently on screen — genuinely working, not a placeholder button.

## 1. API Surface

All under `analytics.*`, each taking `{ locationId, from, to }` (reusing the same date-range shape as Phase 7/8/9's own range queries):

| Procedure           | Purpose                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| `revenueByDay`      | Daily revenue series for the range (for the bar chart + CSV export).    |
| `topServices`       | Revenue and count per service, ranked.                                  |
| `topStaff`          | Revenue and appointment count per staff member.                         |
| `paymentMethodMix`  | Revenue share by tender (cash/card/wallet/gift card).                   |
| `customerGrowth`    | New customers this range vs. the equal-length prior range.              |
| `inventorySnapshot` | Current stock value (Σ quantityOnHand × costMinor) and low-stock count. |
| `grossProfit`       | Revenue minus product COGS for the range.                               |
| `revenueForecast`   | Naive trailing-30-day daily average, projected forward.                 |

Permission: `analytics:view` (new) gates all of the above — read-only, no `:manage` counterpart needed since there's nothing to mutate.

## 2. Testing Plan

Integration tests: revenue-by-day sums match known orders, top-services ranking is correct, payment-method mix sums to total revenue, customer growth compares the right two windows, inventory snapshot value arithmetic, gross profit subtracts only PRODUCT-line COGS, cross-tenant isolation. Live smoke test: view the dashboard against seeded orders, confirm the numbers match what Phase 8/9's own smoke tests produced, export a CSV.

## 3. Definition of Done

Permission wired, API surface in §1, `/analytics` dashboard UI with CSV export, integration tests green, live smoke test passed, clean typecheck/lint/build.
