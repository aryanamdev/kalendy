# Phase 12: AI Layer

Design reference: docs/roadmap.md PHASE 12, docs/phase-11-analytics.md (business insights read the same numbers that dashboard already computes), docs/phase-5-customer-crm.md (`Customer.aiSummary` has existed as a schema field since Phase 5 but was never wired to anything that actually generates it), docs/phase-10-marketing.md (campaign drafting extends the campaign builder).

## 0. Scope mapping and non-goals

The roadmap lists eleven "AI ___" bullets. Three are genuinely buildable in this pass — a real LLM call against real data this app already has, with a concrete UI surface that uses the result. The rest need infrastructure this phase can't fabricate (a live phone/chat channel, a training/feedback loop, a workflow engine to attach automation to) and are explicitly deferred, not silently skipped:

- **AI Business Health / AI Revenue Coach / AI Customer Insights** → **built**, collapsed into two features: `ai.generateBusinessInsights` (feeds Phase 11's analytics numbers to the model, returns a short narrative + 2-3 concrete actions — "Business Health" and "Revenue Coach" are the same request against the same data under two roadmap names) and `ai.generateCustomerSummary` (feeds one customer's real visit/spend history to the model, writes the result into `Customer.aiSummary` — the exact field Phase 5 already reserved for this and never populated).
- **AI Marketing Assistant** → **built**, narrowly: `ai.suggestCampaignMessage` drafts a campaign subject/body from the campaign's name/channel/audience, in the Phase 10 campaign builder. Not a general content generator — one button, one job.
- **AI Receptionist** (a live inbound phone/chat channel) and **AI Waitlist** (autonomous outbound texting to fill cancellations) are **non-goals** — both need a live communication channel wired to a real phone number or chat widget, which is Phase 13 (Communication) territory and doesn't exist yet. Building the AI half without the channel it talks through would be a demo, not a feature.
- **AI Scheduling** (autonomous booking optimization) and **AI Automation Builder** (natural-language-to-workflow) are **non-goals** — both need Phase 14's Automation Engine (triggers/actions to optimize or generate) as their foundation, which doesn't exist yet either. Sequenced correctly, these become real Phase 14 extensions once that engine exists, not a fake toggle now.
- **AI Pricing** (autonomous price changes) and **AI Inventory Forecast beyond Phase 9's heuristic** are **non-goals** — both need a real demand model trained on meaningfully more transaction history than a fresh install has, and autonomously changing prices/reorder points is a consequential action this pass isn't going to hand to an LLM without a human in the loop. Phase 9 already ships an honest naive forecast; layering an LLM re-narration on top of the same small numbers wouldn't add real signal.
- **AI Staff Coach** is a **non-goal** — it would need individual performance data the app has only thinly (Phase 3's `PerformanceReview` is manager-entered, not a rich enough signal to coach from credibly).

## 1. Provider Abstraction

Same shape as `EmailProvider`/`MessageProvider` (Phase 10 §0's established pattern): one real interface, a graceful no-op when unconfigured.

- **`AiProvider`**: `generate(params: { system: string; prompt: string; maxTokens?: number }): Promise<string>`.
- **`AnthropicAiProvider`**: calls the Anthropic Messages API (`@anthropic-ai/sdk`) when `ANTHROPIC_API_KEY` is set.
- **`UnconfiguredAiProvider`**: throws a clean `TRPCError({ code: "PRECONDITION_FAILED", message: "AI isn't configured for this environment." })` — not a mocked response pretending to be a real generation, the same honesty the console email/message providers already commit to (they log instead of pretending to send; this fails clearly instead of pretending to think).

No caching, no streaming, no conversation history — every call is a single stateless request/response, because every use case here (summarize this data, draft this message) is naturally one-shot.

## 2. API Surface

| Procedure                     | Permission                | Purpose                                                             |
| ----------------------------- | ------------------------- | ------------------------------------------------------------------- |
| `ai.generateBusinessInsights` | `analytics:view`          | Narrative summary + actions over a date range's analytics.          |
| `ai.generateCustomerSummary`  | `customer_records:manage` | Summarize one customer's history; persists to `Customer.aiSummary`. |
| `ai.suggestCampaignMessage`   | `campaigns:manage`        | Draft a subject/body for a campaign in progress.                    |

## 3. Testing Plan

Integration tests: each procedure with a fake `AiProvider` (deterministic stub — tests never call the real Anthropic API) verifying the right data is assembled into the prompt and the right side effect happens (customer summary actually persists), and that all three procedures fail cleanly with `PRECONDITION_FAILED` when no provider is configured. Live smoke test: with a real `ANTHROPIC_API_KEY` if available in the test environment, generate one real business insight and confirm it renders; otherwise confirm the clean "not configured" error surfaces correctly in the UI rather than a crash.

## 4. Definition of Done

Provider abstraction, API surface in §2, UI buttons in Analytics/Customer/Marketing, integration tests green (against the fake provider), clean typecheck/lint/build, and a live check that the "not configured" path degrades gracefully when `ANTHROPIC_API_KEY` is absent (the realistic state of this dev environment).
