import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as locationsService from "@/features/locations/server/service";
import * as inventoryService from "@/features/inventory/server/service";
import * as vendorsService from "@/features/vendors/server/service";
import * as purchaseOrdersService from "../service";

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
    const vendor = await vendorsService.createVendor(scopedDb, org.id, verifiedUser.id, {
      name: "Acme Supply",
    });
    const product = await inventoryService.createProduct(scopedDb, org.id, verifiedUser.id, {
      name: "Shampoo",
      sku: "SHMP-1",
      cost: 5,
      reorderThreshold: 0,
      consumption: [],
    });
    return { user: verifiedUser, org, location, vendor, product };
  });
}

describe("purchase orders service (phase 9)", () => {
  beforeEach(async () => {
    await db.stockMovement.deleteMany({});
    await db.productStock.deleteMany({});
    await db.purchaseOrderLineItem.deleteMany({});
    await db.purchaseOrder.deleteMany({});
    await db.product.deleteMany({});
    await db.vendor.deleteMany({});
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

  it("creates a draft PO, marks it ordered, then partially and fully receives it", async () => {
    const { user, org, location, vendor, product } = await createFixture(
      "owner1@test.local",
      "Salon One",
    );

    const po = await withOrgContext(org.id, (scopedDb) =>
      purchaseOrdersService.createPurchaseOrder(scopedDb, org.id, user.id, {
        locationId: location.id,
        vendorId: vendor.id,
        lines: [{ productId: product.id, quantityOrdered: 10, unitCost: 5 }],
      }),
    );
    expect(po.status).toBe("DRAFT");

    const ordered = await withOrgContext(org.id, (scopedDb) =>
      purchaseOrdersService.markOrdered(scopedDb, org.id, user.id, po.id),
    );
    expect(ordered.status).toBe("ORDERED");

    const lineId = po.lines[0]!.id;
    const partiallyReceived = await withOrgContext(org.id, (scopedDb) =>
      purchaseOrdersService.receivePurchaseOrder(scopedDb, org.id, user.id, {
        purchaseOrderId: po.id,
        lines: [{ lineId, quantityReceived: 6 }],
      }),
    );
    expect(partiallyReceived.status).toBe("ORDERED"); // not fully received yet

    const stockAfterPartial = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.listStock(scopedDb, location.id),
    );
    expect(stockAfterPartial.find((s) => s.product.id === product.id)!.quantityOnHand).toBe(6);

    const fullyReceived = await withOrgContext(org.id, (scopedDb) =>
      purchaseOrdersService.receivePurchaseOrder(scopedDb, org.id, user.id, {
        purchaseOrderId: po.id,
        lines: [{ lineId, quantityReceived: 4 }],
      }),
    );
    expect(fullyReceived.status).toBe("RECEIVED");
    expect(fullyReceived.receivedAt).not.toBeNull();

    const finalStock = await withOrgContext(org.id, (scopedDb) =>
      inventoryService.listStock(scopedDb, location.id),
    );
    expect(finalStock.find((s) => s.product.id === product.id)!.quantityOnHand).toBe(10);
  });

  it("rejects receiving more than was ordered", async () => {
    const { user, org, location, vendor, product } = await createFixture(
      "owner2@test.local",
      "Salon Two",
    );
    const po = await withOrgContext(org.id, (scopedDb) =>
      purchaseOrdersService.createPurchaseOrder(scopedDb, org.id, user.id, {
        locationId: location.id,
        vendorId: vendor.id,
        lines: [{ productId: product.id, quantityOrdered: 5, unitCost: 5 }],
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        purchaseOrdersService.receivePurchaseOrder(scopedDb, org.id, user.id, {
          purchaseOrderId: po.id,
          lines: [{ lineId: po.lines[0]!.id, quantityReceived: 6 }],
        }),
      ),
    ).rejects.toThrow(/can't receive more than ordered/i);
  });

  it("blocks cancelling a fully received order, but allows cancelling a draft", async () => {
    const { user, org, location, vendor, product } = await createFixture(
      "owner3@test.local",
      "Salon Three",
    );
    const po = await withOrgContext(org.id, (scopedDb) =>
      purchaseOrdersService.createPurchaseOrder(scopedDb, org.id, user.id, {
        locationId: location.id,
        vendorId: vendor.id,
        lines: [{ productId: product.id, quantityOrdered: 3, unitCost: 5 }],
      }),
    );

    const cancelled = await withOrgContext(org.id, (scopedDb) =>
      purchaseOrdersService.cancelPurchaseOrder(scopedDb, org.id, user.id, po.id),
    );
    expect(cancelled.status).toBe("CANCELLED");

    const po2 = await withOrgContext(org.id, (scopedDb) =>
      purchaseOrdersService.createPurchaseOrder(scopedDb, org.id, user.id, {
        locationId: location.id,
        vendorId: vendor.id,
        lines: [{ productId: product.id, quantityOrdered: 3, unitCost: 5 }],
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      purchaseOrdersService.receivePurchaseOrder(scopedDb, org.id, user.id, {
        purchaseOrderId: po2.id,
        lines: [{ lineId: po2.lines[0]!.id, quantityReceived: 3 }],
      }),
    );
    await expect(
      withOrgContext(org.id, (scopedDb) =>
        purchaseOrdersService.cancelPurchaseOrder(scopedDb, org.id, user.id, po2.id),
      ),
    ).rejects.toThrow(/fully received/i);
  });

  it("cross-tenant: an org cannot see another org's purchase orders", async () => {
    const fixtureA = await createFixture("ownerA@test.local", "Org A");
    const { org: orgB } = await createFixture("ownerB@test.local", "Org B");
    await withOrgContext(fixtureA.org.id, (scopedDb) =>
      purchaseOrdersService.createPurchaseOrder(scopedDb, fixtureA.org.id, fixtureA.user.id, {
        locationId: fixtureA.location.id,
        vendorId: fixtureA.vendor.id,
        lines: [{ productId: fixtureA.product.id, quantityOrdered: 1, unitCost: 5 }],
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.purchaseOrder.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
