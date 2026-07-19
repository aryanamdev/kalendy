# Phase 14: Automation Engine

Design reference: docs/roadmap.md PHASE 14. Reuses Phase 1's `Notification`, Phase 6's `WaitlistEntry`, Phase 10/13's `EmailProvider`/`MessageProvider` — an automation's actions are the same real operations those phases already do, triggered by a rule instead of a person clicking a button.

## 0. Scope mapping and non-goals

- **Triggers / Conditions / Actions** are real: a `Workflow` fires on one of a fixed set of real domain events (appointment cancelled, appointment completed, customer created, order completed, low stock reached) and runs an ordered list of real actions (notify the owner, message the customer, tag the customer, notify the waitlist). This is the honest core of "automation" — a rule that actually does something when something real happens.
- **Delays** are a **non-goal**. A delayed step means "come back and do this in N hours, unattended" — that needs a durable background job scheduler (a queue with persistence and a worker process) that doesn't exist anywhere in this app; Next.js Route Handlers only run while there's a request in flight. Building a "delay" field that silently does nothing (or worse, blocks the request for N minutes) would be exactly the placeholder the project's golden rules forbid. Every action in a workflow here runs **immediately**, synchronously with the trigger, the same request-response cycle — like the rest of this app's event-driven pieces (e.g. `notifyOrgMember`, phase-1-foundation.md §4.7).
- **Loops** are a **non-goal** for the same reason — a loop that "waits until condition X" needs the same durable scheduler as Delays.
- **Approvals** are a **non-goal** — an approval step pauses a workflow mid-run waiting on a human, which again needs durable, resumable execution state this app has no infrastructure for.
- **Retries** are a **non-goal** as an automation _feature_ — but each action already fails independently and is logged with its own error (see `WorkflowRun` below), so one action failing (e.g. the customer has no email) doesn't block the others from running, and the failure is visible, not silently swallowed. That's the honest version of "resilience" available without a retry-capable job queue.
- **No-code workflow builder** is real but scoped to the fixed trigger/action vocabulary above — not an arbitrary visual node graph. Every trigger and action is a real, tested code path, not a generic scripting surface.

## 1. Data Model

- **`Workflow`**: `organizationId`, `name`, `triggerType` (`APPOINTMENT_CANCELLED`/`APPOINTMENT_COMPLETED`/`CUSTOMER_CREATED`/`ORDER_COMPLETED`/`LOW_STOCK`), `isActive`, `createdByUserId`.
- **`WorkflowAction`**: `workflowId`, `sortOrder`, `actionType` (`NOTIFY_OWNER`/`SEND_CUSTOMER_MESSAGE`/`ADD_CUSTOMER_TAG`/`NOTIFY_WAITLIST`), `config` (`Json` — e.g. `{ message, channel }` for `SEND_CUSTOMER_MESSAGE`, `{ tag }` for `ADD_CUSTOMER_TAG`).
- **`WorkflowRun`**: `workflowId`, `triggerContext` (`Json` — what fired it, e.g. the appointment/customer id), `actionResults` (`Json` — per-action success/error, so a partial failure is visible), `ranAt`. Append-only, like `AuditLog`.

## 2. API Surface

| Procedure                        | Permission          | Purpose                               |
| -------------------------------- | ------------------- | ------------------------------------- |
| `workflows.list/get`             | `automation:view`   | Workflow definitions + recent runs.   |
| `workflows.create/update/delete` | `automation:manage` | Define trigger + ordered actions.     |
| `workflows.toggle`               | `automation:manage` | Activate/deactivate without deleting. |
| `workflows.listRuns`             | `automation:view`   | Execution history for one workflow.   |

Execution itself isn't a client-callable procedure — it's invoked server-side from the five trigger points (`cancelAppointment`/`bulkCancel`, `checkOut`, `createCustomer`, `orders.checkout`, `inventory.adjustStock`/consumption), after their own transaction commits (actions send real emails/messages — a network call, which per this app's own established rule, phase-1-foundation.md §4.7, must never happen inside an open DB transaction).

## 3. Permission Registry

`automation:view`, `automation:manage` — new.

## 4. Testing Plan

Integration tests: each trigger type fires only its matching active workflows, each action type performs its real effect (notification created, message sent via the provider, tag added, waitlist notified), one action failing doesn't stop the next action from running and is recorded in `actionResults`, an inactive workflow never fires, cross-tenant isolation. Live smoke test: build a workflow on "appointment cancelled" → notify waitlist + notify owner, cancel a real appointment, confirm both effects happened and the run appears in history.

## 5. Definition of Done

Schema + RLS migration, permissions wired, trigger points wired into the five existing service functions, API surface in §2, workflow builder + run history UI, integration tests green, live smoke test passed, clean typecheck/lint/build.
