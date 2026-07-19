import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as locationsService from "@/features/locations/server/service";
import * as servicesService from "@/features/services/server/service";
import * as inventoryService from "../service";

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
    const locationA = await locationsService.createLocation(
      scopedDb,
      org.id,
      verifiedUser.id,
      org.timezone,
      {
        name: "Main",
      },
    );
    const locationB = await locationsService.createLocation(
      scopedDb,
      org.id,
      verifiedUser.id,
      org.timezone,
      {
        name: "Second",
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
    return { user: verifiedUser, org, locationA, locationB, service };
  });
}

describe("inventory service (phase 9)", () => {
  beforeEach(async () => {
    await db.stockMovement.deleteMany({});
    await db.productStock.deleteMany({});
    await db.purchaseOrderLineItem.deleteMany({});
    await db.purchaseOrder.deleteMany({});
    await db.stockTransfer.deleteMany({});
    await db.serviceProductConsumption.deleteMany({});
    await db.product.deleteMany({});
    await db.vendor.deleteMany({});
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

  it("rejects a duplicate SKU within the same org", async () => {
    const { user, org } = await createFixture("owner1@test.local", "Salon One");
    await withOrgContext(org.id, (scopedDb) =>
      inventoryService.createProduct(scopedDb, org.id, user.id, {
        name: "Shampoo",
        sku: "SHMP-1",
        cost: 5,
        reorderThreshold: 0,
        consumption: [],
      }),
    );
    await expect(
      withOrgContext(org.id, (scopedDb) =>
        inventoryService.createProduct(scopedDb, org.id, user.id, {
          name: "Shampoo 2",
          sku: "shmp-1",
          cost: 5,
          reorderThreshold: 0,
          consumption: [],
        }),
      ),
    ).rejects.toThrow(/already exists/i);
  });

  it("links a product to a service's consumption and lists it back", async () => {
    const { user, org, service } = await createFixture("owner2@test.local", "Salon Two");
    const product = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.createProduct(scopedDb, org.id, user.id, {
        name: "Developer",
        sku: "DEV-1",
        cost: 3,
        reorderThreshold: 5,
        consumption: [{ serviceId: service.id, quantityPerService: 2 }],
      }),
    );
    const list = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.listProducts(scopedDb),
    );
    const found = list.find((p) => p.id === product.id)!;
    expect(found.consumptionLinks).toHaveLength(1);
    expect(found.consumptionLinks[0]!.quantityPerService).toBe(2);
  });

  it("defaults quantityOnHand to 0 for products with no stock row, and adjustStock updates the running total", async () => {
    const { user, org, locationA } = await createFixture("owner3@test.local", "Salon Three");
    const product = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.createProduct(scopedDb, org.id, user.id, {
        name: "Towels",
        sku: "TWL-1",
        cost: 2,
        reorderThreshold: 10,
        consumption: [],
      }),
    );

    const beforeStock = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.listStock(scopedDb, locationA.id),
    );
    expect(beforeStock.find((s) => s.product.id === product.id)!.quantityOnHand).toBe(0);

    await withOrgContext(org.id, (scopedDb) =>
      inventoryService.adjustStock(scopedDb, org.id, user.id, {
        productId: product.id,
        locationId: locationA.id,
        quantityDelta: 20,
        reason: "Initial count",
      }),
    );
    const afterStock = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.listStock(scopedDb, locationA.id),
    );
    expect(afterStock.find((s) => s.product.id === product.id)!.quantityOnHand).toBe(20);

    const low = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.lowStock(scopedDb, locationA.id),
    );
    expect(low.find((s) => s.product.id === product.id)).toBeUndefined(); // 20 >= threshold 10

    await withOrgContext(org.id, (scopedDb) =>
      inventoryService.adjustStock(scopedDb, org.id, user.id, {
        productId: product.id,
        locationId: locationA.id,
        quantityDelta: -15,
        reason: "Shrinkage",
      }),
    );
    const lowAfterShrinkage = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.lowStock(scopedDb, locationA.id),
    );
    expect(lowAfterShrinkage.find((s) => s.product.id === product.id)!.quantityOnHand).toBe(5);
  });

  it("transfers stock atomically between two locations and rejects an over-large transfer", async () => {
    const { user, org, locationA, locationB } = await createFixture(
      "owner4@test.local",
      "Salon Four",
    );
    const product = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.createProduct(scopedDb, org.id, user.id, {
        name: "Wax",
        sku: "WAX-1",
        cost: 4,
        reorderThreshold: 0,
        consumption: [],
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      inventoryService.adjustStock(scopedDb, org.id, user.id, {
        productId: product.id,
        locationId: locationA.id,
        quantityDelta: 10,
        reason: "Initial",
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        inventoryService.createTransfer(scopedDb, org.id, user.id, {
          productId: product.id,
          fromLocationId: locationA.id,
          toLocationId: locationB.id,
          quantity: 15,
        }),
      ),
    ).rejects.toThrow(/not enough stock/i);

    await withOrgContext(org.id, (scopedDb) =>
      inventoryService.createTransfer(scopedDb, org.id, user.id, {
        productId: product.id,
        fromLocationId: locationA.id,
        toLocationId: locationB.id,
        quantity: 4,
      }),
    );

    const stockA = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.listStock(scopedDb, locationA.id),
    );
    const stockB = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.listStock(scopedDb, locationB.id),
    );
    expect(stockA.find((s) => s.product.id === product.id)!.quantityOnHand).toBe(6);
    expect(stockB.find((s) => s.product.id === product.id)!.quantityOnHand).toBe(4);
  });

  it("forecast reports null daysRemaining with no recent usage, and a number once usage exists", async () => {
    const { user, org, locationA } = await createFixture("owner5@test.local", "Salon Five");
    const product = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.createProduct(scopedDb, org.id, user.id, {
        name: "Foil",
        sku: "FOIL-1",
        cost: 1,
        reorderThreshold: 0,
        consumption: [],
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      inventoryService.adjustStock(scopedDb, org.id, user.id, {
        productId: product.id,
        locationId: locationA.id,
        quantityDelta: 100,
        reason: "Initial",
      }),
    );
    const noUsage = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.forecast(scopedDb, locationA.id),
    );
    expect(noUsage.find((f) => f.product.id === product.id)!.daysRemaining).toBeNull();

    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.stockMovement.create({
        data: {
          organizationId: org.id,
          productId: product.id,
          locationId: locationA.id,
          kind: "SOLD",
          quantityDelta: -30,
          createdByUserId: user.id,
        },
      }),
    );
    const withUsage = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.forecast(scopedDb, locationA.id),
    );
    const row = withUsage.find((f) => f.product.id === product.id)!;
    expect(row.avgDailyUsage).toBeCloseTo(1, 5); // 30 units / 30 days
    expect(row.daysRemaining).toBeCloseTo(100, 5); // 100 on hand / 1 per day
  });

  it("expiringSoon lists received batches within the window, not outside it", async () => {
    const { user, org, locationA } = await createFixture("owner6@test.local", "Salon Six");
    const product = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.createProduct(scopedDb, org.id, user.id, {
        name: "Color",
        sku: "COLOR-1",
        cost: 6,
        reorderThreshold: 0,
        consumption: [],
      }),
    );
    const soon = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    const farAway = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.stockMovement.createMany({
        data: [
          {
            organizationId: org.id,
            productId: product.id,
            locationId: locationA.id,
            kind: "RECEIVED",
            quantityDelta: 5,
            expiresAt: soon,
            createdByUserId: user.id,
          },
          {
            organizationId: org.id,
            productId: product.id,
            locationId: locationA.id,
            kind: "RECEIVED",
            quantityDelta: 5,
            expiresAt: farAway,
            createdByUserId: user.id,
          },
        ],
      }),
    );

    const expiring = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.expiringSoon(scopedDb, locationA.id, 30),
    );
    expect(expiring).toHaveLength(1);
    expect(expiring[0]!.expiresAt!.getTime()).toBe(soon.getTime());
  });

  it("cross-tenant: an org cannot see another org's products or stock", async () => {
    const fixtureA = await createFixture("ownerA@test.local", "Org A");
    const { org: orgB } = await createFixture("ownerB@test.local", "Org B");
    await withOrgContext(fixtureA.org.id, (scopedDb) =>
      inventoryService.createProduct(scopedDb, fixtureA.org.id, fixtureA.user.id, {
        name: "A's Product",
        sku: "A-1",
        cost: 1,
        reorderThreshold: 0,
        consumption: [],
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.product.findMany({}));
    expect(seenFromB).toHaveLength(0);
  });
});
