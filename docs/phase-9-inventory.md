# Phase 9: Inventory

Design reference: docs/roadmap.md PHASE 9, docs/phase-4-service-management.md (Product Consumption was on that phase's bullet list but never built — no `Product` model existed yet; it's built here instead, alongside Phase 9's own Consumption bullet, as one integration), docs/phase-8-payments-pos.md (retail products become a new POS line kind).

## 0. Scope mapping and non-goals

- **Warehouses** are **not** a new entity — this app already has `Location` as the physical-site concept (Phase 2), and inventory is scoped per `Location` the same way appointments and staff already are. A parallel "Warehouse" hierarchy would just be a second name for the same thing.
- **Products / Vendors / Purchase Orders / Receiving / Transfers / Stock Adjustments** are the core: a `Product` catalog, `Vendor` suppliers, `PurchaseOrder` → receive → stock increases, `StockTransfer` between locations, manual `adjustStock` for shrinkage/damage/counts. Every stock change — received, sold, consumed, adjusted, transferred — writes one `StockMovement` row; `ProductStock.quantityOnHand` is a maintained running total, exactly the same ledger-plus-running-total shape this codebase already uses for `Customer.walletBalanceMinor` + `CustomerWalletTransaction` (Phase 5). Movements are append-only, like `AuditLog`.
- **Consumption**: a `Service` can declare it consumes N units of a `Product` per performance (`ServiceProductConsumption`). Selling that service through POS checkout (Phase 8) now also decrements the location's stock and logs a `CONSUMED` movement — automatically, not a separate manual step.
- **Retail sale**: `Product` gets an optional `priceMinor`; products with one are sellable as a new `orders.checkout` line kind (`PRODUCT`), alongside services/gift cards/memberships/packages.
- **Low Stock**: a query (`quantityOnHand < product.reorderThreshold`), not a new table.
- **Forecasting**: a real but deliberately simple heuristic — days-of-stock-remaining = current `quantityOnHand` ÷ average daily `SOLD`+`CONSUMED` movement volume over the trailing 30 days. Not demand forecasting, seasonality, or ML — a naive linear projection, clearly labeled as an estimate. Upgrade path: a real trend model, if the naive average proves too noisy in practice.
- **Expiry**: `StockMovement.expiresAt` is set optionally when receiving a batch; "expiring soon" lists recent `RECEIVED` movements whose `expiresAt` falls in the next 30 days. This is an approximation (it doesn't do FIFO batch-consumption tracking to net out what's already been sold from that specific batch) — full lot/batch tracking is a **non-goal**, the received-batch view is still genuinely useful for a manager scanning for stock about to turn.
- **Barcode**: a `barcode` string field on `Product`, searchable in the product list and purchase-order receiving screen. This is how barcode scanning actually works in most small-business software — a USB/Bluetooth scanner types the code into whatever text field has focus, like a fast keyboard. **Non-goal**: camera-based scanning (needs a device-camera library + permissions UI) and **QR code generation/rendering** (needs a rendering library) — out of scope for this pass.
- **Oversell**: selling or consuming more than `quantityOnHand` is allowed, not blocked — the running total just goes negative. A haircut still happens if the salon is out of shampoo; blocking the sale would be worse than an accurate low/negative stock number the low-stock report already surfaces. This is the same judgment call most POS systems ship with a toggle for; this app defaults to "allow," noted here rather than silently decided.

## 1. Data Model

- **`Vendor`**: `organizationId`, `name`, `contactName?`, `email?`, `phone?`, `notes?`, `status` (`ACTIVE`/`INACTIVE`).
- **`Product`**: `organizationId`, `name`, `sku` (unique per org), `barcode?`, `costMinor`, `priceMinor?` (null = not sold retail, consumption-only), `reorderThreshold`, `status`.
- **`ProductStock`**: `productId`, `locationId`, `quantityOnHand` — unique per (product, location).
- **`StockMovement`**: `organizationId`, `productId`, `locationId`, `kind` (`RECEIVED`/`SOLD`/`CONSUMED`/`ADJUSTED`/`TRANSFER_IN`/`TRANSFER_OUT`), `quantityDelta` (signed), `reason?`, `expiresAt?`, `purchaseOrderId?`, `orderLineItemId?`, `createdByUserId`, `createdAt`. Append-only, like `AuditLog`.
- **`PurchaseOrder`**: `organizationId`, `locationId`, `vendorId`, `status` (`DRAFT`/`ORDERED`/`RECEIVED`/`CANCELLED`), `orderedAt?`, `receivedAt?`, `createdByUserId`.
- **`PurchaseOrderLineItem`**: `purchaseOrderId`, `productId`, `quantityOrdered`, `quantityReceived`, `unitCostMinor`.
- **`StockTransfer`**: `organizationId`, `productId`, `fromLocationId`, `toLocationId`, `quantity`, `createdByUserId`, `createdAt`. Immediate, not a multi-step shipment — **non-goal**: in-transit status.
- **`ServiceProductConsumption`**: `serviceId`, `productId`, `quantityPerService` — links Phase 4's `Service` to `Product`.

`OrderLineItemKind` (Phase 8) gains `PRODUCT`. `OrderLineItem` gains `productId?`.

## 2. API Surface

| Procedure                                                   | Permission                                        | Purpose                               |
| ----------------------------------------------------------- | ------------------------------------------------- | ------------------------------------- |
| `vendors.list/create/update/delete`                         | `inventory:view` / `inventory:manage`             | Supplier directory.                   |
| `products.list/create/update/delete`                        | `inventory:view` / `inventory:manage`             | Catalog, including consumption links. |
| `productStock.list`                                         | `inventory:view`                                  | Per-location on-hand quantities.      |
| `productStock.adjust`                                       | `inventory:manage`                                | Manual correction with a reason.      |
| `productStock.lowStock`                                     | `inventory:view`                                  | Below-reorder-threshold report.       |
| `productStock.expiringSoon`                                 | `inventory:view`                                  | Received batches expiring in 30 days. |
| `productStock.forecast`                                     | `inventory:view`                                  | Days-of-stock-remaining heuristic.    |
| `purchaseOrders.list/get/create/markOrdered/receive/cancel` | `purchase_orders:view` / `purchase_orders:manage` | PO lifecycle.                         |
| `stockTransfers.list/create`                                | `inventory:manage`                                | Move stock between locations.         |

## 3. Permission Registry

`inventory:view`, `inventory:manage`, `purchase_orders:view`, `purchase_orders:manage` — new.

## 4. Testing Plan

Integration tests: receiving a PO increases stock and logs a movement, consumption decrements stock on a POS service sale, retail product sale decrements stock, manual adjustment with correct running total, transfer moves stock atomically between two locations, low-stock/expiring-soon/forecast query correctness, cross-tenant isolation. Live smoke test: create a vendor and product, raise and receive a PO, sell the product and a service that consumes it through POS, verify stock decremented, check the low-stock report.

## 5. Definition of Done

Schema + RLS migration, permissions wired, API surface in §2, inventory management UI (products/vendors/purchase orders/stock/transfers) + POS integration for retail sale and consumption, integration tests green, live smoke test passed, clean typecheck/lint/build.
