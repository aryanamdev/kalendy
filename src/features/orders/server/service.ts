import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { runWorkflows } from "@/server/automation/run";
import { dispatchWebhooks } from "@/server/webhooks/dispatch";
import { generateGiftCardCode } from "@/features/gift-cards/server/service";
import type {
  CheckoutInput,
  CheckoutLineInput,
  ListOrdersInput,
  RefundPaymentInput,
} from "../schemas";

const ORDER_INCLUDE = {
  customer: { select: { id: true, name: true } },
  lines: true,
  discounts: true,
  payments: true,
} as const;

type TxClient = Omit<
  TenantScopedClient,
  "$extends" | "$disconnect" | "$connect" | "$transaction" | "$use"
>;

interface PricedLine {
  input: CheckoutLineInput;
  description: string;
  unitPriceMinor: number;
  taxRateBps: number;
  taxRateId: string | null;
  totalMinor: number;
}

/**
 * Splits `totalToAllocate` across `weights` proportionally, in integer minor units that sum back
 * to exactly `totalToAllocate` (Math.round on each share can drift by a cent or two across many
 * lines; the drift is corrected on the last line rather than left to silently under/over-total).
 */
function allocateProportionally(totalToAllocate: number, weights: number[]): number[] {
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (weightSum <= 0 || totalToAllocate === 0) return weights.map(() => 0);
  const shares = weights.map((w) => Math.round((totalToAllocate * w) / weightSum));
  const drift = totalToAllocate - shares.reduce((a, b) => a + b, 0);
  if (drift !== 0) shares[shares.length - 1]! += drift;
  return shares;
}

async function priceLine(
  scopedDb: TenantScopedClient,
  customerId: string | undefined,
  defaultTaxRateBps: number,
  defaultTaxRateId: string | null,
  line: CheckoutLineInput,
): Promise<PricedLine> {
  let description: string;
  let unitPriceMinor: number;
  let taxRateBps = 0;
  let taxRateId: string | null = null;

  switch (line.kind) {
    case "SERVICE": {
      if (!line.serviceId)
        throw new TRPCError({ code: "BAD_REQUEST", message: "serviceId is required." });
      const service = await scopedDb.service.findFirst({
        where: { id: line.serviceId, status: "ACTIVE" },
      });
      if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });
      description = service.name;
      unitPriceMinor = service.priceMinor;
      if (service.taxRateId) {
        const rate = await scopedDb.taxRate.findFirst({
          where: { id: service.taxRateId, isActive: true },
        });
        if (rate) {
          taxRateId = rate.id;
          taxRateBps = rate.rateBps;
        }
      } else {
        taxRateId = defaultTaxRateId;
        taxRateBps = defaultTaxRateBps;
      }
      break;
    }
    case "GIFT_CARD_PRODUCT": {
      if (!line.giftCardProductId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "giftCardProductId is required." });
      }
      const product = await scopedDb.giftCardProduct.findFirst({
        where: { id: line.giftCardProductId, status: "ACTIVE" },
      });
      if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Gift card not found." });
      description = product.name;
      unitPriceMinor = product.valueMinor;
      break;
    }
    case "MEMBERSHIP_PLAN": {
      if (!customerId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A customer is required to sell a membership.",
        });
      if (!line.membershipPlanId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "membershipPlanId is required." });
      }
      if (line.quantity !== 1) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Memberships can only be sold one at a time.",
        });
      }
      const plan = await scopedDb.membershipPlan.findFirst({
        where: { id: line.membershipPlanId, status: "ACTIVE" },
      });
      if (!plan) throw new TRPCError({ code: "NOT_FOUND", message: "Membership plan not found." });
      description = plan.name;
      unitPriceMinor = plan.priceMinor;
      taxRateId = defaultTaxRateId;
      taxRateBps = defaultTaxRateBps;
      break;
    }
    case "PACKAGE": {
      if (!customerId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A customer is required to sell a package.",
        });
      if (!line.packageId)
        throw new TRPCError({ code: "BAD_REQUEST", message: "packageId is required." });
      const pkg = await scopedDb.package.findFirst({
        where: { id: line.packageId, status: "ACTIVE" },
      });
      if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "Package not found." });
      description = pkg.name;
      unitPriceMinor = pkg.priceMinor;
      taxRateId = defaultTaxRateId;
      taxRateBps = defaultTaxRateBps;
      break;
    }
    case "PACKAGE_REDEMPTION": {
      if (!customerId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A customer is required to redeem a package.",
        });
      if (!line.customerPackageId || !line.packageItemId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "customerPackageId and packageItemId are required.",
        });
      }
      if (line.quantity !== 1) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Add package redemptions one at a time.",
        });
      }
      const customerPackage = await scopedDb.customerPackage.findFirst({
        where: { id: line.customerPackageId, customerId, status: "ACTIVE" },
      });
      if (!customerPackage) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Active package not found for this customer.",
        });
      }
      const packageItem = await scopedDb.packageItem.findFirst({
        where: { id: line.packageItemId, packageId: customerPackage.packageId },
        include: { service: { select: { name: true } } },
      });
      if (!packageItem)
        throw new TRPCError({ code: "NOT_FOUND", message: "Package item not found." });
      const redeemedCount = await scopedDb.customerPackageRedemption.count({
        where: { customerPackageId: customerPackage.id, packageItemId: packageItem.id },
      });
      if (redeemedCount >= packageItem.quantity) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `No redemptions remaining for ${packageItem.service.name} on this package.`,
        });
      }
      description = `${packageItem.service.name} (package redemption)`;
      unitPriceMinor = 0;
      break;
    }
    case "WALLET_TOPUP": {
      if (!customerId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A customer is required for a wallet top-up.",
        });
      if (line.amount === undefined || line.amount <= 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A positive amount is required for a wallet top-up.",
        });
      }
      description = "Wallet top-up";
      unitPriceMinor = Math.round(line.amount * 100);
      break;
    }
    case "PRODUCT": {
      if (!line.productId)
        throw new TRPCError({ code: "BAD_REQUEST", message: "productId is required." });
      const product = await scopedDb.product.findFirst({
        where: { id: line.productId, status: "ACTIVE" },
      });
      if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found." });
      if (product.priceMinor === null) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This product isn't sold retail." });
      }
      description = product.name;
      unitPriceMinor = product.priceMinor;
      taxRateId = defaultTaxRateId;
      taxRateBps = defaultTaxRateBps;
      break;
    }
  }

  const totalMinor = unitPriceMinor * line.quantity;
  return { input: line, description, unitPriceMinor, taxRateBps, taxRateId, totalMinor };
}

async function decrementStock(
  tx: TxClient,
  organizationId: string,
  actorUserId: string,
  locationId: string,
  productId: string,
  quantity: number,
  kind: "SOLD" | "CONSUMED",
  orderLineItemId: string,
) {
  // Oversell is allowed, not blocked (phase-9-inventory.md §0) — the running total just goes
  // negative, which the low-stock report already surfaces.
  await tx.productStock.upsert({
    where: { productId_locationId: { productId, locationId } },
    create: { organizationId, productId, locationId, quantityOnHand: -quantity },
    update: { quantityOnHand: { decrement: quantity } },
  });
  await tx.stockMovement.create({
    data: {
      organizationId,
      productId,
      locationId,
      kind,
      quantityDelta: -quantity,
      orderLineItemId,
      createdByUserId: actorUserId,
    },
  });
}

async function applySideEffects(
  tx: TxClient,
  organizationId: string,
  actorUserId: string,
  customerId: string | undefined,
  locationId: string,
  lineId: string,
  priced: PricedLine,
) {
  switch (priced.input.kind) {
    case "GIFT_CARD_PRODUCT": {
      // One card issued per unit purchased — a quantity of 3 means 3 separately redeemable codes,
      // not one card worth 3x (a gift card only has one balance, it can't represent "3 cards").
      for (let i = 0; i < priced.input.quantity; i++) {
        let code = generateGiftCardCode();
        // Vanishingly unlikely, but codes are org-unique — retry once on collision rather than fail the sale.
        if (await tx.giftCard.findFirst({ where: { code } })) code = generateGiftCardCode();
        await tx.giftCard.create({
          data: {
            organizationId,
            code,
            giftCardProductId: priced.input.giftCardProductId,
            initialValueMinor: priced.unitPriceMinor,
            balanceMinor: priced.unitPriceMinor,
            purchasedByCustomerId: customerId,
          },
        });
      }
      break;
    }
    case "MEMBERSHIP_PLAN": {
      await tx.customerMembership.create({
        data: {
          organizationId,
          customerId: customerId!,
          membershipPlanId: priced.input.membershipPlanId!,
        },
      });
      break;
    }
    case "PACKAGE": {
      // One CustomerPackage per unit purchased (each tracks its own included-service quantities
      // independently) — same reasoning as GIFT_CARD_PRODUCT above.
      for (let i = 0; i < priced.input.quantity; i++) {
        await tx.customerPackage.create({
          data: { organizationId, customerId: customerId!, packageId: priced.input.packageId! },
        });
      }
      break;
    }
    case "PACKAGE_REDEMPTION": {
      await tx.customerPackageRedemption.create({
        data: {
          organizationId,
          customerPackageId: priced.input.customerPackageId!,
          packageItemId: priced.input.packageItemId!,
          orderLineItemId: lineId,
        },
      });
      break;
    }
    case "WALLET_TOPUP": {
      await tx.customer.update({
        where: { id: customerId! },
        data: { walletBalanceMinor: { increment: priced.unitPriceMinor } },
      });
      await tx.customerWalletTransaction.create({
        data: {
          organizationId,
          customerId: customerId!,
          amountMinor: priced.unitPriceMinor,
          reason: "POS wallet top-up",
          createdByUserId: actorUserId,
        },
      });
      break;
    }
    case "PRODUCT": {
      await decrementStock(
        tx,
        organizationId,
        actorUserId,
        locationId,
        priced.input.productId!,
        priced.input.quantity,
        "SOLD",
        lineId,
      );
      break;
    }
    case "SERVICE": {
      const consumption = await tx.serviceProductConsumption.findMany({
        where: { serviceId: priced.input.serviceId! },
      });
      for (const link of consumption) {
        await decrementStock(
          tx,
          organizationId,
          actorUserId,
          locationId,
          link.productId,
          link.quantityPerService * priced.input.quantity,
          "CONSUMED",
          lineId,
        );
      }
      break;
    }
  }
}

export async function checkout(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CheckoutInput,
) {
  if (input.customerId) {
    const customer = await scopedDb.customer.findFirst({ where: { id: input.customerId } });
    if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });
  }

  const defaultTaxRate = await scopedDb.taxRate.findFirst({
    where: { isDefault: true, isActive: true },
  });
  const priced = await Promise.all(
    input.lines.map((line) =>
      priceLine(
        scopedDb,
        input.customerId,
        defaultTaxRate?.rateBps ?? 0,
        defaultTaxRate?.id ?? null,
        line,
      ),
    ),
  );

  const subtotalMinor = priced.reduce((sum, l) => sum + l.totalMinor, 0);

  // Discounts are allocated per line (not just totaled) so tax — computed below — applies to each
  // line's post-discount amount, not its full price. Taxing a pre-discount amount would overcharge
  // tax on every coupon or membership-discounted sale.
  const lineDiscounts = priced.map(() => 0);
  let discountMinor = 0;
  const discountRecords: {
    source: "MEMBERSHIP" | "COUPON";
    amountMinor: number;
    couponId?: string;
    reason?: string;
  }[] = [];

  if (input.customerId) {
    const membership = await scopedDb.customerMembership.findFirst({
      where: { customerId: input.customerId, status: "ACTIVE" },
      include: { membershipPlan: true },
    });
    if (membership && membership.membershipPlan.discountBps > 0) {
      const serviceWeights = priced.map((l) => (l.input.kind === "SERVICE" ? l.totalMinor : 0));
      const serviceSubtotal = serviceWeights.reduce((sum, w) => sum + w, 0);
      const amount = Math.round((serviceSubtotal * membership.membershipPlan.discountBps) / 10000);
      if (amount > 0) {
        allocateProportionally(amount, serviceWeights).forEach(
          (share, i) => (lineDiscounts[i]! += share),
        );
        discountMinor += amount;
        discountRecords.push({
          source: "MEMBERSHIP",
          amountMinor: amount,
          reason: membership.membershipPlan.name,
        });
      }
    }
  }

  let coupon: {
    id: string;
    type: string;
    valueBps: number | null;
    amountMinor: number | null;
  } | null = null;
  if (input.couponCode) {
    const found = await scopedDb.coupon.findFirst({
      where: { code: input.couponCode.toUpperCase(), isActive: true },
    });
    if (!found)
      throw new TRPCError({ code: "NOT_FOUND", message: "Coupon not found or inactive." });
    if (found.expiresAt && found.expiresAt < new Date()) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "This coupon has expired." });
    }
    if (found.maxRedemptions !== null && found.redemptionCount >= found.maxRedemptions) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "This coupon has reached its redemption limit.",
      });
    }
    coupon = found;
    const remaining = subtotalMinor - discountMinor;
    const amount =
      found.type === "PERCENT"
        ? Math.round((remaining * (found.valueBps ?? 0)) / 10000)
        : Math.min(found.amountMinor ?? 0, remaining);
    if (amount > 0) {
      const weights = priced.map((l, i) => l.totalMinor - lineDiscounts[i]!);
      allocateProportionally(amount, weights).forEach((share, i) => (lineDiscounts[i]! += share));
      discountMinor += amount;
      discountRecords.push({
        source: "COUPON",
        amountMinor: amount,
        couponId: found.id,
        reason: found.code,
      });
    }
  }

  const lineTaxes = priced.map((l, i) => {
    const taxableBase = Math.max(0, l.totalMinor - lineDiscounts[i]!);
    return Math.round((taxableBase * l.taxRateBps) / 10000);
  });
  const taxMinor = lineTaxes.reduce((sum, t) => sum + t, 0);

  const totalMinor = subtotalMinor - discountMinor + taxMinor + input.tipMinor;
  const paymentsTotal = input.payments.reduce((sum, p) => sum + p.amountMinor, 0);
  if (paymentsTotal !== totalMinor) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Payments total ${paymentsTotal} does not match order total ${totalMinor}.`,
    });
  }

  // Resolve tender-specific state before the transaction so failures surface as clean errors.
  let cashDrawerSessionId: string | null = null;
  if (input.payments.some((p) => p.method === "CASH")) {
    const openSession = await scopedDb.cashDrawerSession.findFirst({
      where: { locationId: input.locationId, status: "OPEN" },
    });
    if (!openSession) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Open a cash drawer before accepting cash.",
      });
    }
    cashDrawerSessionId = openSession.id;
  }

  const resolvedGiftCards = new Map<string, { id: string; balanceMinor: number }>();
  for (const payment of input.payments) {
    if (payment.method === "GIFT_CARD") {
      if (!payment.giftCardCode) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "giftCardCode is required for a GIFT_CARD payment.",
        });
      }
      const card = await scopedDb.giftCard.findFirst({
        where: { code: payment.giftCardCode.toUpperCase(), status: "ACTIVE" },
      });
      if (!card)
        throw new TRPCError({ code: "NOT_FOUND", message: "Gift card not found or inactive." });
      const alreadyUsed =
        resolvedGiftCards.get(payment.giftCardCode.toUpperCase())?.balanceMinor ?? 0;
      if (card.balanceMinor - alreadyUsed < payment.amountMinor) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Insufficient gift card balance." });
      }
      resolvedGiftCards.set(payment.giftCardCode.toUpperCase(), {
        id: card.id,
        balanceMinor: alreadyUsed + payment.amountMinor,
      });
    }
    if (payment.method === "WALLET") {
      if (!input.customerId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A customer is required for a WALLET payment.",
        });
      const customer = await scopedDb.customer.findFirstOrThrow({
        where: { id: input.customerId },
      });
      const walletUsage = input.payments
        .filter((p) => p.method === "WALLET")
        .reduce((sum, p) => sum + p.amountMinor, 0);
      if (customer.walletBalanceMinor < walletUsage) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Insufficient wallet balance." });
      }
    }
  }

  const order = await scopedDb.$transaction(async (tx) => {
    const order = await tx.order.create({
      data: {
        organizationId,
        locationId: input.locationId,
        customerId: input.customerId,
        appointmentId: input.appointmentId,
        subtotalMinor,
        discountMinor,
        taxMinor,
        tipMinor: input.tipMinor,
        tipStaffId: input.tipStaffId,
        totalMinor,
        createdByUserId: actorUserId,
      },
    });

    for (const [i, line] of priced.entries()) {
      const created = await tx.orderLineItem.create({
        data: {
          organizationId,
          orderId: order.id,
          kind: line.input.kind,
          serviceId: line.input.serviceId,
          giftCardProductId: line.input.giftCardProductId,
          membershipPlanId: line.input.membershipPlanId,
          packageId: line.input.packageId,
          customerPackageId: line.input.customerPackageId,
          packageItemId: line.input.packageItemId,
          productId: line.input.productId,
          taxRateId: line.taxRateId,
          staffId: line.input.staffId,
          description: line.description,
          quantity: line.input.quantity,
          unitPriceMinor: line.unitPriceMinor,
          taxMinor: lineTaxes[i]!,
          totalMinor: line.totalMinor,
        },
      });
      await applySideEffects(
        tx,
        organizationId,
        actorUserId,
        input.customerId,
        input.locationId,
        created.id,
        line,
      );
    }

    for (const discount of discountRecords) {
      await tx.orderDiscount.create({
        data: {
          organizationId,
          orderId: order.id,
          couponId: discount.couponId,
          source: discount.source,
          amountMinor: discount.amountMinor,
          reason: discount.reason,
        },
      });
    }
    if (coupon) {
      await tx.coupon.update({
        where: { id: coupon.id },
        data: { redemptionCount: { increment: 1 } },
      });
    }

    for (const payment of input.payments) {
      let giftCardId: string | undefined;
      if (payment.method === "GIFT_CARD") {
        const resolved = resolvedGiftCards.get(payment.giftCardCode!.toUpperCase())!;
        giftCardId = resolved.id;
        const card = await tx.giftCard.update({
          where: { id: resolved.id },
          data: { balanceMinor: { decrement: payment.amountMinor } },
        });
        if (card.balanceMinor <= 0) {
          await tx.giftCard.update({ where: { id: resolved.id }, data: { status: "DEPLETED" } });
        }
      }
      if (payment.method === "WALLET") {
        await tx.customer.update({
          where: { id: input.customerId! },
          data: { walletBalanceMinor: { decrement: payment.amountMinor } },
        });
        await tx.customerWalletTransaction.create({
          data: {
            organizationId,
            customerId: input.customerId!,
            amountMinor: -payment.amountMinor,
            reason: "POS payment",
            createdByUserId: actorUserId,
          },
        });
      }
      await tx.orderPayment.create({
        data: {
          organizationId,
          orderId: order.id,
          method: payment.method,
          amountMinor: payment.amountMinor,
          giftCardId,
          cashDrawerSessionId: payment.method === "CASH" ? cashDrawerSessionId : null,
        },
      });
    }

    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "order.checkout",
      entityType: "Order",
      entityId: order.id,
      after: { totalMinor, lineCount: priced.length, paymentCount: input.payments.length },
    });

    return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: ORDER_INCLUDE });
  });

  const orderContext = {
    orderId: order.id,
    customerId: order.customerId ?? undefined,
    locationId: order.locationId,
  };
  await runWorkflows(scopedDb, organizationId, "ORDER_COMPLETED", orderContext);
  await dispatchWebhooks(scopedDb, organizationId, "ORDER_COMPLETED", orderContext);

  const touchedProductIds = new Set<string>();
  for (const line of priced) {
    if (line.input.kind === "PRODUCT" && line.input.productId) {
      touchedProductIds.add(line.input.productId);
    } else if (line.input.kind === "SERVICE" && line.input.serviceId) {
      const consumption = await scopedDb.serviceProductConsumption.findMany({
        where: { serviceId: line.input.serviceId },
      });
      consumption.forEach((c) => touchedProductIds.add(c.productId));
    }
  }
  for (const productId of touchedProductIds) {
    const stock = await scopedDb.productStock.findFirst({
      where: { productId, locationId: input.locationId },
      include: { product: true },
    });
    if (stock && stock.quantityOnHand < stock.product.reorderThreshold) {
      const lowStockContext = { productId, locationId: input.locationId };
      await runWorkflows(scopedDb, organizationId, "LOW_STOCK", lowStockContext);
      await dispatchWebhooks(scopedDb, organizationId, "LOW_STOCK", lowStockContext);
    }
  }
  return order;
}

export async function listOrders(scopedDb: TenantScopedClient, input: ListOrdersInput) {
  return scopedDb.order.findMany({
    where: {
      locationId: input.locationId,
      customerId: input.customerId,
      ...(input.from || input.to
        ? {
            createdAt: {
              gte: input.from ? new Date(`${input.from}T00:00:00.000Z`) : undefined,
              lt: input.to
                ? new Date(new Date(`${input.to}T00:00:00.000Z`).getTime() + 86400000)
                : undefined,
            },
          }
        : {}),
    },
    include: ORDER_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
}

export async function getOrder(scopedDb: TenantScopedClient, orderId: string) {
  const order = await scopedDb.order.findFirst({ where: { id: orderId }, include: ORDER_INCLUDE });
  if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
  return order;
}

export async function refundPayment(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: RefundPaymentInput,
) {
  const payment = await scopedDb.orderPayment.findFirst({ where: { id: input.paymentId } });
  if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "Payment not found." });

  const refundable = payment.amountMinor - payment.refundedMinor;
  if (input.amountMinor > refundable) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Only ${refundable} minor units are refundable on this payment.`,
    });
  }

  const order = await scopedDb.order.findFirstOrThrow({ where: { id: payment.orderId } });

  return scopedDb.$transaction(async (tx) => {
    await tx.orderPayment.update({
      where: { id: payment.id },
      data: { refundedMinor: { increment: input.amountMinor } },
    });

    if (payment.method === "GIFT_CARD" && payment.giftCardId) {
      await tx.giftCard.update({
        where: { id: payment.giftCardId },
        data: { balanceMinor: { increment: input.amountMinor }, status: "ACTIVE" },
      });
    }
    if (payment.method === "WALLET" && order.customerId) {
      await tx.customer.update({
        where: { id: order.customerId },
        data: { walletBalanceMinor: { increment: input.amountMinor } },
      });
      await tx.customerWalletTransaction.create({
        data: {
          organizationId,
          customerId: order.customerId,
          amountMinor: input.amountMinor,
          reason: input.reason ?? "POS refund",
          createdByUserId: actorUserId,
        },
      });
    }

    const allPayments = await tx.orderPayment.findMany({ where: { orderId: order.id } });
    const totalRefunded = allPayments.reduce(
      (sum, p) =>
        sum + (p.id === payment.id ? p.refundedMinor + input.amountMinor : p.refundedMinor),
      0,
    );
    const newStatus = totalRefunded >= order.totalMinor ? "REFUNDED" : "PARTIALLY_REFUNDED";
    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: { status: newStatus },
      include: ORDER_INCLUDE,
    });

    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "order.payment_refunded",
      entityType: "OrderPayment",
      entityId: payment.id,
      after: { amountMinor: input.amountMinor, reason: input.reason },
    });

    return updatedOrder;
  });
}
