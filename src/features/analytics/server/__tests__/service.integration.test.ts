import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as locationsService from "@/features/locations/server/service";
import * as servicesService from "@/features/services/server/service";
import * as customersService from "@/features/customers/server/service";
import * as cashDrawerService from "@/features/cash-drawer/server/service";
import * as ordersService from "@/features/orders/server/service";
import * as inventoryService from "@/features/inventory/server/service";
import * as analyticsService from "../service";

const TODAY = new Date().toISOString().slice(0, 10);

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
    await cashDrawerService.openDrawer(scopedDb, org.id, verifiedUser.id, {
      locationId: location.id,
      openingFloat: 0,
    });
    return { user: verifiedUser, org, location, service, customer };
  });
}

describe("analytics service (phase 11)", () => {
  beforeEach(async () => {
    await db.stockMovement.deleteMany({});
    await db.productStock.deleteMany({});
    await db.product.deleteMany({});
    await db.orderPayment.deleteMany({});
    await db.orderDiscount.deleteMany({});
    await db.customerPackageRedemption.deleteMany({});
    await db.orderLineItem.deleteMany({});
    await db.order.deleteMany({});
    await db.cashDrawerSession.deleteMany({});
    await db.appointmentService.deleteMany({});
    await db.appointment.deleteMany({});
    await db.customer.deleteMany({});
    await db.service.deleteMany({});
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

  it("sums revenue by day and matches the total across a range", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner1@test.local",
      "Salon One",
    );
    await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 5000 }],
      }),
    );

    const byDay = await withOrgContext(org.id, (scopedDb) =>
      analyticsService.revenueByDay(scopedDb, { locationId: location.id, from: TODAY, to: TODAY }),
    );
    expect(byDay).toHaveLength(1);
    expect(byDay[0]!.revenueMinor).toBe(5000);
  });

  it("ranks top services by revenue", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner2@test.local",
      "Salon Two",
    );
    const service2 = await withOrgContext(org.id, (scopedDb) =>
      servicesService.createService(scopedDb, org.id, user.id, {
        name: "Color",
        durationMinutes: 60,
        price: 120,
        currency: "USD",
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        requiresRoom: false,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [
          { kind: "SERVICE", serviceId: service.id, quantity: 1 },
          { kind: "SERVICE", serviceId: service2.id, quantity: 1 },
        ],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 17000 }],
      }),
    );

    const top = await withOrgContext(org.id, (scopedDb) =>
      analyticsService.topServices(scopedDb, { locationId: location.id, from: TODAY, to: TODAY }),
    );
    expect(top).toHaveLength(2);
    expect(top[0]!.name).toBe("Color");
    expect(top[0]!.revenueMinor).toBe(12000);
    expect(top[1]!.name).toBe("Haircut");
  });

  it("computes payment method mix net of refunds", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner3@test.local",
      "Salon Three",
    );
    const order = await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [{ kind: "SERVICE", serviceId: service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 5000 }],
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      ordersService.refundPayment(scopedDb, org.id, user.id, {
        paymentId: order.payments[0]!.id,
        amountMinor: 1000,
      }),
    );

    const mix = await withOrgContext(org.id, (scopedDb) =>
      analyticsService.paymentMethodMix(scopedDb, {
        locationId: location.id,
        from: TODAY,
        to: TODAY,
      }),
    );
    expect(mix).toEqual([{ method: "CASH", revenueMinor: 4000 }]);
  });

  it("counts new customers in the current window vs the prior equal-length window", async () => {
    const { user, org } = await createFixture("owner4@test.local", "Salon Four");
    // fixture already created 1 customer ("Jane Doe") today.
    await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "New One", tags: [] }),
    );

    const growth = await withOrgContext(org.id, (scopedDb) =>
      analyticsService.customerGrowth(scopedDb, {
        locationId: "00000000-0000-7000-8000-000000000000",
        from: TODAY,
        to: TODAY,
      }),
    );
    expect(growth.current).toBe(2);
    expect(growth.prior).toBe(0);
    expect(growth.growthPercent).toBe(100);
  });

  it("computes inventory snapshot value and low-stock count", async () => {
    const { user, org, location } = await createFixture("owner5@test.local", "Salon Five");
    const product = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.createProduct(scopedDb, org.id, user.id, {
        name: "Shampoo",
        sku: "SHMP-1",
        cost: 5,
        reorderThreshold: 10,
        consumption: [],
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      inventoryService.adjustStock(scopedDb, org.id, user.id, {
        productId: product.id,
        locationId: location.id,
        quantityDelta: 4,
        reason: "Initial",
      }),
    );

    const snapshot = await withOrgContext(org.id, (scopedDb) =>
      analyticsService.inventorySnapshot(scopedDb, location.id),
    );
    expect(snapshot.valueMinor).toBe(4 * 500); // 4 units * $5.00 cost
    expect(snapshot.lowStockCount).toBe(1); // 4 < reorderThreshold 10
  });

  it("computes gross profit as revenue minus product COGS", async () => {
    const { user, org, location, service, customer } = await createFixture(
      "owner6@test.local",
      "Salon Six",
    );
    const product = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.createProduct(scopedDb, org.id, user.id, {
        name: "Shampoo",
        sku: "SHMP-1",
        cost: 5,
        price: 20,
        reorderThreshold: 0,
        consumption: [],
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      inventoryService.adjustStock(scopedDb, org.id, user.id, {
        productId: product.id,
        locationId: location.id,
        quantityDelta: 10,
        reason: "Initial",
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        lines: [
          { kind: "SERVICE", serviceId: service.id, quantity: 1 },
          { kind: "PRODUCT", productId: product.id, quantity: 1 },
        ],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 7000 }],
      }),
    );

    const profit = await withOrgContext(org.id, (scopedDb) =>
      analyticsService.grossProfit(scopedDb, { locationId: location.id, from: TODAY, to: TODAY }),
    );
    expect(profit.revenueMinor).toBe(7000);
    expect(profit.cogsMinor).toBe(500); // 1 unit sold at $5 cost
    expect(profit.grossProfitMinor).toBe(6500);
  });

  it("cross-tenant: an org's analytics never include another org's orders", async () => {
    const fixtureA = await createFixture("ownerA@test.local", "Org A");
    const { org: orgB, location: locationB } = await createFixture("ownerB@test.local", "Org B");
    await withOrgContext(fixtureA.org.id, (scopedDb) =>
      ordersService.checkout(scopedDb, fixtureA.org.id, fixtureA.user.id, {
        locationId: fixtureA.location.id,
        customerId: fixtureA.customer.id,
        lines: [{ kind: "SERVICE", serviceId: fixtureA.service.id, quantity: 1 }],
        tipMinor: 0,
        payments: [{ method: "CASH", amountMinor: 5000 }],
      }),
    );

    const byDayB = await withOrgContext(orgB.id, (scopedDb) =>
      analyticsService.revenueByDay(scopedDb, { locationId: locationB.id, from: TODAY, to: TODAY }),
    );
    expect(byDayB[0]!.revenueMinor).toBe(0);
  });
});
