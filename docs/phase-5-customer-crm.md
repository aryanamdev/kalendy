# Phase 5: Customer CRM

Design reference: docs/roadmap.md PHASE 5, docs/ARCHITECTURE.md.

## 0. Non-goals

- **Appointments & Timeline-as-bookings.** Roadmap PHASE 6 ("Booking Engine — design before implementation") owns the `Appointment` model, availability, and lifecycle. No `Appointment` model exists yet. This phase's "Timeline" is a read-only feed over the records this phase _does_ own (notes, files, communications, reviews, referrals, color formulas, loyalty/wallet transactions, membership/package purchases) — it has no appointment rows to include yet and gets them for free once Phase 6 lands (same `customerId` foreign key convention).
- **Package/membership redemption & consumption.** Phase 4 already models what a `Package`/`MembershipPlan` _is_. This phase records that a customer _owns_ one (a purchase), not remaining-use tracking or check-in redemption — that belongs to the booking/POS flow (Phase 6/8), which is the only place a "used a credit" event actually occurs.
- **AI-generated profile summaries.** `Customer.aiSummary` is a plain staff-editable text field. No LLM integration; that's later-phase (AI Concierge, PHASE 14) territory. The field exists now so the schema doesn't need to change when that phase lands.
- **Real communication sending.** `CustomerCommunication` is a log of communications that happened (call notes, an SMS you sent through some other tool), not a send integration. Actual email/SMS delivery is a later phase.

## 1. Data Model

### Customer

The core CRM record. Not tied to a `User` — most customers never log in.

- Identity/contact: `name`, `email?`, `phone?`, `dateOfBirth?`, `gender?`, address fields.
- `tags String[]`, `source?` (how they found the business), `status` (`ACTIVE`/`ARCHIVED`, soft-retirement — matches Locations/Staff/Services).
- `medicalNotes String?` — single evolving free-text field (not a list, so no separate table; see Allergies below for the list case). **Column-level encrypted at rest** (AES-256-GCM, `PII_ENCRYPTION_KEY`, `src/lib/crypto.ts`'s `encryptPii`/`decryptPii`) per ARCHITECTURE.md §5's data-minimization requirement — encrypted on write in `updateMedical`, decrypted on read in `getCustomer` only (never in `listCustomers`, which never displays it).
- `preferences Json?` — open-ended per-business-type preference bag (preferred stylist, product preferences, communication channel, ...). A dedicated key/value table would just reimplement what Postgres `jsonb` already does natively.
- `aiSummary String?` — see non-goals.
- `loyaltyPoints Int @default(0)`, `walletBalanceMinor Int @default(0)` — cached balances, kept in sync with their ledgers (below) inside the same transaction as every mutation, same pattern as denormalized counts elsewhere in the schema.

Search: trigram GIN indexes on `name`/`email`/`phone`, matching the `User` model's existing fuzzy-search pattern.

### List-shaped sub-records (own table because they're genuinely a list with their own lifecycle)

- `CustomerNote` — `body`, `authorUserId?`, `pinned`, `createdAt`.
- `CustomerFile` — join to the existing `File` model (mirrors `StaffDocument`); covers both "Photos" and "Files" roadmap items — a photo is just a file with an image MIME type, no separate model needed.
- `CustomerAllergy` — `allergen`, `severity?` (`LOW`/`MEDIUM`/`HIGH`), `note?`. A list of discrete, safety-critical items, unlike the single `medicalNotes` blob. `allergen` and `note` are encrypted at rest the same way as `medicalNotes`; `severity` stays a plain enum — on its own it identifies nothing about the person, and encrypting it would cost type safety and queryability for no privacy benefit.
- `CustomerColorFormula` — `name`, `formula`, `notes?`.
- `CustomerConsentForm` — `title`, `fileId?` (signed copy), `signedAt?`, `status` (`PENDING`/`SIGNED`/`EXPIRED`).
- `CustomerReferral` — `referrerCustomerId`, `referredCustomerId`, `status` (`PENDING`/`CONVERTED`).
- `CustomerReview` — `rating` (1-5), `comment?`.
- `CustomerCommunication` — `channel` (`EMAIL`/`SMS`/`CALL`/`IN_PERSON`/`OTHER`), `direction` (`INBOUND`/`OUTBOUND`), `subject?`, `body?`, `occurredAt`.
- `CustomerMembership` — links to Phase 4 `MembershipPlan`; `status` (`ACTIVE`/`CANCELLED`/`EXPIRED`), `startedAt`, `endsAt?`.
- `CustomerPackage` — links to Phase 4 `Package`; `purchasedAt`, `expiresAt?`, `status` (`ACTIVE`/`EXPIRED`).

### Ledgers (append-only, money/points — need an audit trail, not just a mutable counter)

- `CustomerLoyaltyTransaction` — `points` (signed), `reason`, `createdByUserId?`.
- `CustomerWalletTransaction` — `amountMinor` (signed), `reason`, `createdByUserId?`.

Both are written inside a `$transaction` alongside the balance update on `Customer`, same "replace/adjust atomically" discipline used for working hours and package items in earlier phases.

## 2. Permission Registry

Grouped by sensitivity/domain rather than one permission per sub-feature (10 new keys, comparable density to Phase 4's 14):

| Key                           | Covers                                                                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `customers:view`              | Read a customer's full profile: contact info, tags, notes, files, color formulas, consent forms, referrals, reviews, communications, membership/package ownership, cached loyalty/wallet balances, timeline. |
| `customers:create`            | Create a customer.                                                                                                                                                                                           |
| `customers:update`            | Edit contact info, tags, preferences, AI summary.                                                                                                                                                            |
| `customers:delete`            | Archive a customer.                                                                                                                                                                                          |
| `customer_medical:view`       | View `medicalNotes` and allergies — gated separately; sensitive even to otherwise-privileged roles.                                                                                                          |
| `customer_medical:manage`     | Edit `medicalNotes` and allergies.                                                                                                                                                                           |
| `customer_records:manage`     | Create/edit notes, files, color formulas, consent forms, referrals, reviews, communications — the non-financial, non-medical record types.                                                                   |
| `customer_loyalty:manage`     | Post a loyalty point adjustment.                                                                                                                                                                             |
| `customer_wallet:manage`      | Post a wallet transaction. Kept separate from loyalty — real money, matches how `payroll:manage` was split out from other staff permissions in Phase 3.                                                      |
| `customer_memberships:manage` | Assign/cancel a membership or package to a customer.                                                                                                                                                         |

### Default role matrix (additions)

- **Owner**: all.
- **Admin**: all.
- **Manager**: `customers:view/create/update`, `customer_medical:view/manage`, `customer_records:manage`, `customer_loyalty:manage`, `customer_memberships:manage`. Not `customers:delete` (matches `locations:delete` being Admin+-only) or `customer_wallet:manage` (matches `payroll:manage` being Admin+-only — money).
- **Staff**: `customers:view`, `customer_medical:view` (must see allergies before performing a service), `customer_records:manage` (adds notes/color formulas during service — their actual job). Nothing else.

## 3. API Surface (tRPC router: `customers`)

| Procedure                                                                                                 | Permission                    |
| --------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `list`, `get`                                                                                             | `customers:view`              |
| `create`                                                                                                  | `customers:create`            |
| `update`                                                                                                  | `customers:update`            |
| `archive`                                                                                                 | `customers:delete`            |
| `updateMedical` (medicalNotes + allergy replace-all)                                                      | `customer_medical:manage`     |
| `addNote`, `addFile`, `addColorFormula`, `addConsentForm`, `addReferral`, `addReview`, `addCommunication` | `customer_records:manage`     |
| `adjustLoyalty`                                                                                           | `customer_loyalty:manage`     |
| `adjustWallet`                                                                                            | `customer_wallet:manage`      |
| `assignMembership`, `cancelMembership`, `assignPackage`                                                   | `customer_memberships:manage` |
| `timeline`                                                                                                | `customers:view`              |

## 4. Feature Design Detail

- **Timeline** is a single query that pulls the last N rows from each list-shaped table + both ledgers for one customer, tags each row with its source type, and sorts by `createdAt`/`occurredAt` in application code (no new table, no cross-table SQL UNION — small N, simplicity over a materialized feed).
- **Allergies & medical notes** are updated together via one `updateMedical` procedure (replace-all on allergies, same atomic-replace pattern as Phase 2/3/4 array fields) — one screen, one save action, one permission check.
- **Loyalty/wallet balance integrity**: `Customer.loyaltyPoints`/`walletBalanceMinor` are never written directly by any router input; only `adjustLoyalty`/`adjustWallet` touch them, and only by `increment`-ing inside the same transaction as the ledger insert.

## 5. UI Surfaces

- `/customers` — list, search (name/email/phone), create dialog.
- `/customers/[customerId]` — tabbed profile: Overview (contact, tags, preferences, loyalty/wallet balance), Timeline, Notes & Files, Medical (allergies + notes, permission-gated tab), Memberships & Packages, Communications, Reviews & Referrals, Color Formulas, Consent Forms.

## 6. Testing Plan

Integration tests per sub-area (cross-tenant isolation, permission enforcement, ledger/balance atomicity) plus a live Playwright smoke test through customer creation → note/file/color-formula/consent-form → medical update → loyalty/wallet adjustment → membership assignment → timeline read.

## 7. Definition of Done (this phase)

Schema + RLS migration, permissions wired, `customers` router covering §3, UI surfaces in §5, integration tests green, live smoke test passed, clean typecheck/lint/build.
