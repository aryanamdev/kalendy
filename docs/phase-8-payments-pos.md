# Phase 8: Payments & POS

Design reference: docs/roadmap.md PHASE 8, docs/ARCHITECTURE.md, docs/phase-6-booking-engine.md (checkout is how a booked `Appointment`'s services get paid for), docs/phase-5-customer-crm.md (wallet balance, loyalty points already live on `Customer`).

## 0. Scope mapping and non-goals

The roadmap's 14 bullets collapse into one real surface — checkout — plus the records it produces:

- **Cart** is client-side React state, not a persisted draft. A `Order` row is only ever created already `COMPLETED` (or later `REFUNDED`/`PARTIALLY_REFUNDED`) — there's no `OPEN`/draft status to manage, no abandoned-cart cleanup, no multi-device cart sync. If the browser tab closes mid-checkout, the cart is gone and nothing was ever persisted; this matches how the roadmap's own "Cash Drawer" and "Register Closing" bullets already assume a single front-desk session, not a distributed cart.
- **Checkout** is one atomic mutation (`orders.checkout`) that prices every line, applies discounts/coupons/membership pricing, captures payments across tenders, debits gift cards/wallet, records package redemptions, and writes one audit entry — not a multi-step wizard with server-side intermediate state.
- **Split Payments** is `payments: [...]` on that one mutation — multiple tenders (cash + gift card + wallet, say) summing to the order total, not a separate "split" flow.
- **Discounts / Coupons / Membership Redemption** are three ways the same `OrderDiscount` gets attached to an order: a manual discount, a `Coupon` code, or the customer's active `CustomerMembership.membershipPlan.discountBps` applied automatically. Per-service membership _credits_ (`MembershipPlanBenefit.creditsPerPeriod`) are a **non-goal** — consuming those correctly needs billing-cycle-aware credit resets (which period is "current," what happens on plan change) that don't exist anywhere yet; only the plan's blanket `discountBps` is wired up.
- **Wallet / Gift Cards** are tender methods that debit `Customer.walletBalanceMinor` (already on the model since Phase 5) or a new `GiftCard.balanceMinor`. Gift cards sold through checkout (`GIFT_CARD_PRODUCT` line) auto-issue a `GiftCard` with a generated code.
- **Package Redemption** draws down a `CustomerPackage`'s included services one unit at a time via `CustomerPackageRedemption` rows (so it can't be over-redeemed past what was purchased) rather than a fire-and-forget "mark as used."
- **Taxes** resolve per line item to an explicit `taxRateId` or the org's default `TaxRate` (already modeled since Phase 2); gift-card and wallet-topup lines are untaxed by default (typical for stored-value sales).
- **Receipts** are the completed `Order` rendered as a printable summary in the browser — not emailed/PDF-generated. Email receipts are a **non-goal** (would need a transactional-email template + delivery infra beyond this phase's scope).
- **Refunds** operate at the `OrderPayment` level (`orders.refundPayment`) and correctly reverse the tender's real effect: a gift-card refund credits the card back, a wallet refund credits the wallet back, cash/card refunds are recorded (the physical hand-back already happened at the register). There's no separate "void" status — a mistaken order is corrected by refunding each of its payments, which the order's own status (`COMPLETED` → `PARTIALLY_REFUNDED` → `REFUNDED`) already reflects.
- **Tips** are a flat `tipMinor` + one `tipStaffId` on the order — a single provider gets the tip. Splitting one tip across multiple staff on a multi-service order is a **non-goal**.
- **Cash Drawer / Register Closing** is `CashDrawerSession` (open with a starting float, close with a counted amount, variance computed automatically from the CASH `OrderPayment` rows recorded during the session). A location can have at most one `OPEN` session at a time; cash tenders require one to exist.
- **Card payments** are a _recorded_ tender, not a live-processed one. This app already has a real, live Stripe integration for subscription billing (webhook handler, `Invoice`), but building live in-person card processing needs Stripe Terminal hardware/Elements plus PCI-scoped UI — out of scope here. `CARD` just records that the front desk's existing card terminal already captured the amount, the same trust boundary every non-integrated POS starts from.
- **Products / inventory-backed line items** are explicitly out of scope — Phase 9 (Inventory) hasn't been built yet, so there's nothing to sell besides services, packages, memberships, and gift cards.

## 1. Data Model

- **`Order`**: `organizationId`, `locationId`, `customerId?`, `appointmentId?` (links a checkout back to the booking it's settling), `status` (`COMPLETED`/`PARTIALLY_REFUNDED`/`REFUNDED`), `subtotalMinor`, `discountMinor`, `taxMinor`, `tipMinor`, `tipStaffId?`, `totalMinor`, `createdByUserId`, `createdAt`.
- **`OrderLineItem`**: `orderId`, `kind` (`SERVICE`/`GIFT_CARD_PRODUCT`/`MEMBERSHIP_PLAN`/`PACKAGE`/`PACKAGE_REDEMPTION`/`WALLET_TOPUP`), one of `serviceId?`/`appointmentServiceId?`/`giftCardProductId?`/`membershipPlanId?`/`packageId?`/`customerPackageId?`+`packageItemId?` depending on `kind`, `description` (price/name snapshot), `quantity`, `unitPriceMinor`, `taxRateId?`, `taxMinor`, `totalMinor`, `staffId?` (who sold/performed it — stored for a future payroll/commission link, not wired to Phase 3 payroll in this phase).
- **`OrderDiscount`**: `orderId`, `couponId?`, `source` (`COUPON`/`MEMBERSHIP`/`MANUAL`), `amountMinor`, `reason?`.
- **`Coupon`**: `organizationId`, `code` (unique per org), `type` (`PERCENT`/`FIXED`), `valueBps?`/`amountMinor?`, `maxRedemptions?`, `redemptionCount`, `expiresAt?`, `isActive`.
- **`OrderPayment`**: `orderId`, `method` (`CASH`/`CARD`/`WALLET`/`GIFT_CARD`), `amountMinor`, `giftCardId?`, `refundedMinor` (default 0), `cashDrawerSessionId?` (set for `CASH` tenders).
- **`GiftCard`**: `organizationId`, `code` (unique per org), `giftCardProductId?`, `initialValueMinor`, `balanceMinor`, `status` (`ACTIVE`/`DEPLETED`/`VOID`), `purchasedByCustomerId?`, `issuedAt`.
- **`CustomerPackageRedemption`**: `customerPackageId`, `packageItemId`, `orderLineItemId` — one row per unit redeemed; `PackageItem.quantity - count(redemptions)` is the remaining balance.
- **`CashDrawerSession`**: `organizationId`, `locationId`, `openedByUserId`, `openingFloatMinor`, `status` (`OPEN`/`CLOSED`), `closedByUserId?`, `closingCountedMinor?`, `expectedMinor?`, `varianceMinor?`, `openedAt`, `closedAt?`. Partial unique index enforces at most one `OPEN` session per location.

## 2. API Surface

| Procedure                                | Permission                                | Purpose                                               |
| ---------------------------------------- | ----------------------------------------- | ----------------------------------------------------- |
| `orders.checkout`                        | `orders:checkout`                         | Price + pay + settle a cart in one transaction.       |
| `orders.list` / `orders.get`             | `orders:view`                             | Sales history / receipt view.                         |
| `orders.refundPayment`                   | `orders:refund`                           | Reverse one payment's tender effect.                  |
| `coupons.list/create/update/delete`      | `coupons:view` / `coupons:manage`         | Coupon catalog.                                       |
| `giftCards.issue`                        | `gift_cards:manage`                       | Manually issue a comp/adjustment card outside a sale. |
| `giftCards.getByCode` / `giftCards.list` | `gift_cards:view`                         | Balance lookup at checkout; management list.          |
| `cashDrawer.open/close/current`          | `cash_drawer:manage` / `cash_drawer:view` | Register session lifecycle.                           |

## 3. Permission Registry

`orders:view`, `orders:checkout`, `orders:refund`, `coupons:view`, `coupons:manage`, `cash_drawer:view`, `cash_drawer:manage` — new. `gift_cards:view`/`gift_cards:manage` (Phase 4) are reused for issued-card operations.

## 4. Testing Plan

Integration tests: checkout pricing (subtotal/discount/tax/total arithmetic), split payments summing validation, coupon redemption + max-redemption enforcement, membership discount auto-apply, gift card issue-then-redeem-to-zero, package redemption can't exceed purchased quantity, wallet debit/credit round-trip, refund reverses gift-card/wallet balance correctly, cash drawer open/close variance math, cross-tenant isolation. Live smoke test: build a cart, split-tender checkout, view receipt, refund a payment, open/close a drawer.

## 5. Definition of Done

Schema + RLS migration, permissions wired, API surface in §2, POS checkout UI (cart, tenders, receipt) + sales history + coupons/gift-cards/cash-drawer management UI, integration tests green, live smoke test passed, clean typecheck/lint/build.
