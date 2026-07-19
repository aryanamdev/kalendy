import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as locationsService from "@/features/locations/server/service";
import * as servicesService from "@/features/services/server/service";
import * as taxService from "@/features/tax/server/service";
import * as customersService from "@/features/customers/server/service";
import * as membershipsService from "@/features/memberships/server/service";
import * as packagesService from "@/features/packages/server/service";
import * as giftCardsService from "@/features/gift-cards/server/service";
import * as couponsService from "@/features/coupons/server/service";
import * as cashDrawerService from "@/features/cash-drawer/server/service";
import * as inventoryService from "@/features/inventory/server/service";
import * as ordersService from "../service";

async function createFixture(email: string, orgName: string) {
  const { user, session } = await authService.registerUser(
    { name: "Owner", email, password: "correct-horse-battery-93!" },
    freshMeta(),
  );
  await db.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
  const verifiedUser = { ...user, emailVerified: new Date() };
  const org = await orgService.createOrganization(verifiedUser, session.sessionToken, {
    name: orgName,
    timezone: "UTC",
    defaultCurrency: "USD",
  });

  return withOrgContext(org.id, async (scopedDb) => {
    const location = await locationsService.createLocation(
      scopedDb,
      org.id,
      verifiedUser.id,
      org.timezone,
      {
        name: "Main",
      },
    );
    const taxRate = await taxService.createTaxRate(scopedDb, org.id, verifiedUser.id, {
      name: "Sales Tax",
      ratePercent: 10,
      isDefault: true,
    });
    const service = await servicesService.createService(scopedDb, org.id, verifiedUser.id, {
      name: "Haircut",
      durationMinutes: 30,
      price: 50,
      currency: "USD",
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      requiresRoom: false,
    });
    const customer = await customersService.createCustomer(scopedDb, org.id, verifiedUser.id, {
      name: "Jane Doe",
      tags: [],
    });

    return { user: verifiedUser, org, location, taxRate, service, customer };
  });
}

describe("orders service (phase 8 POS)", () => {
  beforeEach(async () => {
    await db.customerPackageRedemption.deleteMany({});
    await db.orderPayment.deleteMany({});
    await db.orderDiscount.deleteMany({});
    await db.stockMovement.deleteMany({});
    await db.productStock.deleteMany({});
    await db.serviceProductConsumption.deleteMany({});
    await db.product.deleteMany({});
    await db.orderLineItem.deleteMany({});
    await db.order.deleteMany({});
    await db.cashDrawerSession.deleteMany({});
    await db.coupon.deleteMany({});
    await db.giftCard.deleteMany({});
    await db.customerMembership.deleteMany({});
    await db.customerPackage.deleteMany({});
    await db.membershipPlanBenefit.deleteMany({});
    await db.membershipPlan.deleteMany({});
    await db.packageItem.deleteMany({});
    await db.package.deleteMany({});
    await db.giftCardProduct.deleteMany({});
    await db.customer.deleteMany({});
    await db.service.deleteMany({});
    await db.taxRate.deleteMany({});
    await db.location.deleteMany({});
    await db.session.deleteMany({});
    await db.organizationMember.deleteMany({});
    await db.rolePermission.deleteMany({});
    await db.role.deleteMany({});
    await db.subscription.deleteMany({});
    await db.organization.deleteMany({});
    await db.emailVerificationToken.deleteMany({});
    await db.user.deleteMany({});
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("prices a service line with the org default tax rate and takes a single cash payment", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner1@test.local",
      "Salon One",
    );

    await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 100,
      }),
    );

    const order = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 5500 }],
      }),
    );

    expect(order.subtotalMinor).toBe(5000);
    expect(order.taxMinor).toBe(500);
    expect(order.discountMinor).toBe(0);
    expect(order.totalMinor).toBe(5500);
    expect(order.status).toBe("COMPLETED");
    expect(order.lines).toHaveLength(1);
    expect(order.payments[0]!.method).toBe("CASH");
  });

  it("rejects a cash payment when no drawer is open", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner2@test.local",
      "Salon Two",
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        ordersService.checkout(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
          tipMinor: 0,
          payments: [{ method: "CASH", amountMinor: 5500 }],
        }),
      ),
    ).rejects.toThrow(/open a cash drawer/i);
  });

  it("rejects checkout when payment total doesn't match order total", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner3@test.local",
      "Salon Three",
    );
    await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 0,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        ordersService.checkout(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
          tipMinor: 0,
          payments: [{ method: "CASH", amountMinor: 1000 }],
        }),
      ),
    ).rejects.toThrow(/does not match order total/i);
  });

  it("splits payment across cash and a gift card", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner4@test.local",
      "Salon Four",
    );
    await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 0,
      }),
    );
    const card = await withOrgContext(org.id, (scopedDb) =>
      giftCardsService.issueGiftCard(scopedDb, org.id, user.id, {
        value: 20,
        customerId: customer.id,
      }),
    );

    const order = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [
          { method: "GIFT_CARD", amountMinor: 2000, giftCardCode: card.code },
          { method: "CASH", amountMinor: 3500 },
        ],
      }),
    );

    expect(order.totalMinor).toBe(5500);
    expect(order.payments).toHaveLength(2);

    const reloadedCard = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.giftCard.findFirstOrThrow({ where: { id: card.id } }),
    );
    expect(reloadedCard.balanceMinor).toBe(0);
    expect(reloadedCard.status).toBe("DEPLETED");
  });

  it("rejects a gift card payment that exceeds its balance", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner5@test.local",
      "Salon Five",
    );
    const card = await withOrgContext(org.id, (scopedDb) =>
      giftCardsService.issueGiftCard(scopedDb, org.id, user.id, {
        value: 5,
        customerId: customer.id,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        ordersService.checkout(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
          tipMinor: 0,
          payments: [{ method: "GIFT_CARD", amountMinor: 5500, giftCardCode: card.code }],
        }),
      ),
    ).rejects.toThrow(/insufficient gift card balance/i);
  });

  it("applies a fixed coupon discount and increments its redemption count", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner6@test.local",
      "Salon Six",
    );
    const coupon = await withOrgContext(org.id, (scopedDb) =>
      couponsService.createCoupon(scopedDb, org.id, user.id, {
        code: "SAVE10",
        type: "FIXED",
        value: 10,
        maxRedemptions: 1,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 0,
      }),
    );

    // subtotal 5000, discount 1000 -> 4000 taxable at 10% -> tax 400 -> total 4400
    const order = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        couponCode: "save10",
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 4400 }],
      }),
    );

    expect(order.discountMinor).toBe(1000);
    expect(order.totalMinor).toBe(4400);
    expect(order.discounts[0]!.source).toBe("COUPON");

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.coupon.findFirstOrThrow({ where: { id: coupon.id } }),
    );
    expect(reloaded.redemptionCount).toBe(1);
  });

  it("rejects a coupon that has reached its max redemptions", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner7@test.local",
      "Salon Seven",
    );
    await withOrgContext(org.id, (scopedDb) =>
      couponsService.createCoupon(scopedDb, org.id, user.id, {
        code: "ONECODE",
        type: "PERCENT",
        value: 10,
        maxRedemptions: 1,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 0,
      }),
    );
    // First redemption succeeds (5000 - 500 = 4500 taxable @10% = 450 tax => 4950).
    await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        couponCode: "ONECODE",
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 4950 }],
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        ordersService.checkout(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
          couponCode: "ONECODE",
          tipMinor: 0,
          payments: [{ method: "CASH", amountMinor: 4950 }],
        }),
      ),
    ).rejects.toThrow(/redemption limit/i);
  });

  it("auto-applies the customer's active membership discount to service lines only", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner8@test.local",
      "Salon Eight",
    );
    const plan = await withOrgContext(org.id, (scopedDb) =>
      membershipsService.createMembershipPlan(scopedDb, org.id, user.id, {
        name: "Gold",
        price: 0,
        billingCycle: "MONTHLY",
        discountPercent: 20,
        benefits: [],
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customerMembership.create({
        data: { organizationId: org.id, customerId: customer.id, membershipPlanId: plan.id },
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 0,
      }),
    );

    // subtotal 5000, 20% membership discount -> 1000 off -> 4000 taxable @10% -> 400 tax -> total 4400
    const order = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 4400 }],
      }),
    );

    expect(order.discountMinor).toBe(1000);
    expect(order.discounts[0]!.source).toBe("MEMBERSHIP");
  });

  it("sells a package then blocks redeeming it past its purchased quantity", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner9@test.local",
      "Salon Nine",
    );
    const pkg = await withOrgContext(org.id, (scopedDb) =>
      packagesService.createPackage(scopedDb, org.id, user.id, {
        name: "5-Pack",
        price: 200,
        items: [{ serviceId: service.id, quantity: 1 }],
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 0,
      }),
    );

    // Buy the package (untaxed line kinds aside, PACKAGE is taxed at default 10%): 200 + 20 tax = 220.
    const purchase = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "PACKAGE", packageId: pkg.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 22000 }],
      }),
    );
    void purchase;

    const customerPackage = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customerPackage.findFirstOrThrow({ where: { customerId: customer.id } }),
    );
    const packageItem = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.packageItem.findFirstOrThrow({ where: { packageId: pkg.id } }),
    );

    // Redeem the package's one included service — should be free.
    const redemption = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [
          {
            kind: "PACKAGE_REDEMPTION",
            customerPackageId: customerPackage.id,
            packageItemId: packageItem.id,
            quantity: 1,
          },
        ],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 0 }],
      }),
    );
    expect(redemption.totalMinor).toBe(0);

    // Second redemption should be rejected — only 1 unit was purchased.
    await expect(
      withOrgContext(org.id, (scopedDb) =>
        ordersService.checkout(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          lines: [
            {
              kind: "PACKAGE_REDEMPTION",
              customerPackageId: customerPackage.id,
              packageItemId: packageItem.id,
              quantity: 1,
            },
          ],
          tipMinor: 0,
          payments: [{ method: "CASH", amountMinor: 0 }],
        }),
      ),
    ).rejects.toThrow(/no redemptions remaining/i);
  });

  it("debits wallet balance on WALLET payment and rejects insufficient balance", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner10@test.local",
      "Salon Ten",
    );
    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.update({ where: { id: customer.id }, data: { walletBalanceMinor: 3000 } }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        ordersService.checkout(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
          tipMinor: 0,
          payments: [{ method: "WALLET", amountMinor: 5500 }],
        }),
      ),
    ).rejects.toThrow(/insufficient wallet balance/i);

    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.update({ where: { id: customer.id }, data: { walletBalanceMinor: 10000 } }),
    );
    const order = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "WALLET", amountMinor: 5500 }],
      }),
    );
    expect(order.totalMinor).toBe(5500);
    const reloadedCustomer = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.findFirstOrThrow({ where: { id: customer.id } }),
    );
    expect(reloadedCustomer.walletBalanceMinor).toBe(4500);
  });

  it("refundPayment credits a gift card back and moves the order to PARTIALLY_REFUNDED then REFUNDED", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner11@test.local",
      "Salon Eleven",
    );
    const card = await withOrgContext(org.id, (scopedDb) =>
      giftCardsService.issueGiftCard(scopedDb, org.id, user.id, {
        value: 55,
        customerId: customer.id,
      }),
    );
    const order = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "GIFT_CARD", amountMinor: 5500, giftCardCode: card.code }],
      }),
    );
    const paymentId = order.payments[0]!.id;

    const partiallyRefunded = await withOrgContext(org.id, (scopedDb) =>
      ordersService.refundPayment(scopedDb, org.id, user.id, {
        paymentId,
        amountMinor: 2000,
        reason: "test",
      }),
    );
    expect(partiallyRefunded.status).toBe("PARTIALLY_REFUNDED");

    const fullyRefunded = await withOrgContext(org.id, (scopedDb) =>
      ordersService.refundPayment(scopedDb, org.id, user.id, { paymentId, amountMinor: 3500 }),
    );
    expect(fullyRefunded.status).toBe("REFUNDED");

    const reloadedCard = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.giftCard.findFirstOrThrow({ where: { id: card.id } }),
    );
    expect(reloadedCard.balanceMinor).toBe(5500);
    expect(reloadedCard.status).toBe("ACTIVE");
  });

  it("rejects refunding more than a payment's remaining refundable amount", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner12@test.local",
      "Salon Twelve",
    );
    await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 0,
      }),
    );
    const order = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 5500 }],
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        ordersService.refundPayment(scopedDb, org.id, user.id, {
          paymentId: order.payments[0]!.id,
          amountMinor: 6000,
        }),
      ),
    ).rejects.toThrow(/only.*minor units are refundable/i);
  });

  it("cash drawer close computes variance between counted and expected cash", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner13@test.local",
      "Salon Thirteen",
    );
    const session = await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 1,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 5500 }],
      }),
    );

    // Expected = $1 float (100 minor) + 5500 cash = 5600. Counted $55.90 -> variance -10.
    const closed = await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.closeDrawer(scopedDb, org.id, user.id, {
        sessionId: session.id,
        countedAmount: 55.9,
      }),
    );
    expect(closed.expectedMinor).toBe(5600);
    expect(closed.varianceMinor).toBe(-10);
    expect(closed.status).toBe("CLOSED");
  });

  it("rejects opening a second cash drawer for the same location while one is open", async () => {
    const { user, org, location } = await createFixture("owner14@test.local", "Salon Fourteen");
    await withOrgContext(org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
        locationId: location.id,
        openingFloat: 0,
      }),
    );
    await expect(
      withOrgContext(org.id, (scopedDb) =>
        cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
          locationId: location.id,
          openingFloat: 0,
        }),
      ),
    ).rejects.toThrow(/already open/i);
  });

  it("cross-tenant: an org cannot see another org's orders or gift cards", async () => {
    const fixtureA = await createFixture("ownerA@test.local", "Org A");
    const { org: orgB } = await createFixture("ownerB@test.local", "Org B");
    await withOrgContext(fixtureA.org.id, (scopedDb) =>
      cashDrawerService.openDrawer(scopedDb, fixtureA.org.id, fixtureA.user.id, {
        locationId: fixtureA.location.id,
        openingFloat: 0,
      }),
    );
    await withOrgContext(fixtureA.org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, fixtureA.org.id, fixtureA.user.id, {
        locationId: fixtureA.location.id,
        customerId: fixtureA.customer.id,
        lines: [{ kind: "SERVICE", serviceId: fixtureA.service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 5500 }],
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.order.findMany({}));
    expect(seenFromB).toHaveLength(0);
  });

  describe("inventory integration (phase 9)", () => {
    it("selling a retail PRODUCT line decrements stock and logs a SOLD movement", async () => {
      const { user, org, location, customer } = await createFixture(
        "owner15@test.local",
        "Salon Fifteen",
      );
      const product = await withOrgContext(org.id, (scopedDb) =>
        inventoryService.createProduct(scopedDb, org.id, user.id, {
          name: "Shampoo",
          sku: "SHMP-1",
          cost: 5,
          price: 15,
          reorderThreshold: 0,
          consumption: [],
        }),
      );
      await withOrgContext(org.id, (scopedDb) =>
        inventoryService.adjustStock(scopedDb, org.id, user.id, {
          productId: product.id,
          locationId: location.id,
          quantityDelta: 10,
          reason: "Initial stock",
        }),
      );
      await withOrgContext(org.id, (scopedDb) =>
        cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
          locationId: location.id,
          openingFloat: 0,
        }),
      );

      await withOrgContext(org.id, (scopedDb) =>
        ordersService.checkout(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          lines: [{ kind: "PRODUCT", productId: product.id, quantity: 2 }],
          tipMinor: 0,
          payments: [{ method: "CASH", amountMinor: 3300 }], // $30 + 10% default tax
        }),
      );

      const stock = await withOrgContext(org.id, (scopedDb) =>
        inventoryService.listStock(scopedDb, location.id),
      );
      expect(stock.find((s) => s.product.id === product.id)!.quantityOnHand).toBe(8);

      const movements = await withOrgContext(org.id, (scopedDb) =>
        scopedDb.stockMovement.findMany({ where: { productId: product.id, kind: "SOLD" } }),
      );
      expect(movements).toHaveLength(1);
      expect(movements[0]!.quantityDelta).toBe(-2);
    });

    it("selling a SERVICE that consumes a product automatically decrements consumption stock", async () => {
      const { user, org, location, service, customer } = await createFixture(
        "owner16@test.local",
        "Salon Sixteen",
      );
      const product = await withOrgContext(org.id, (scopedDb) =>
        inventoryService.createProduct(scopedDb, org.id, user.id, {
          name: "Color Developer",
          sku: "DEV-1",
          cost: 2,
          reorderThreshold: 0,
          consumption: [{ serviceId: service.id, quantityPerService: 3 }],
        }),
      );
      await withOrgContext(org.id, (scopedDb) =>
        inventoryService.adjustStock(scopedDb, org.id, user.id, {
          productId: product.id,
          locationId: location.id,
          quantityDelta: 50,
          reason: "Initial stock",
        }),
      );
      await withOrgContext(org.id, (scopedDb) =>
        cashDrawerService.openDrawer(scopedDb, org.id, user.id, {
          locationId: location.id,
          openingFloat: 0,
        }),
      );

      await withOrgContext(org.id, (scopedDb) =>
        ordersService.checkout(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 2 }],
          tipMinor: 0,
          payments: [{ method: "CASH", amountMinor: 11000 }],
        }),
      );

      // 2 services x 3 units per service = 6 units consumed.
      const stock = await withOrgContext(org.id, (scopedDb) =>
        inventoryService.listStock(scopedDb, location.id),
      );
      expect(stock.find((s) => s.product.id === product.id)!.quantityOnHand).toBe(44);

      const movements = await withOrgContext(org.id, (scopedDb) =>
        scopedDb.stockMovement.findMany({ where: { productId: product.id, kind: "CONSUMED" } }),
      );
      expect(movements).toHaveLength(1);
      expect(movements[0]!.quantityDelta).toBe(-6);
    });
  });
});
