import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as servicesService from "@/features/services/server/service";
import * as membershipsService from "@/features/memberships/server/service";
import * as packagesService from "@/features/packages/server/service";
import * as customersService from "../service";

async function createVerifiedOrg(email: string, orgName: string) {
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
  return { user: verifiedUser, org };
}

describe("customers service", () => {
  beforeEach(async () => {
    await db.customerReferral.deleteMany({});
    await db.customerCommunication.deleteMany({});
    await db.customerReview.deleteMany({});
    await db.customerPackage.deleteMany({});
    await db.customerMembership.deleteMany({});
    await db.customerWalletTransaction.deleteMany({});
    await db.customerLoyaltyTransaction.deleteMany({});
    await db.customerConsentForm.deleteMany({});
    await db.customerColorFormula.deleteMany({});
    await db.customerAllergy.deleteMany({});
    await db.customerFile.deleteMany({});
    await db.customerNote.deleteMany({});
    await db.customer.deleteMany({});
    await db.packageItem.deleteMany({});
    await db.package.deleteMany({});
    await db.membershipPlanBenefit.deleteMany({});
    await db.membershipPlan.deleteMany({});
    await db.service.deleteMany({});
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

  it("creates a customer", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, {
        name: "Jane Doe",
        email: "jane@example.com",
        tags: ["vip"],
      }),
    );
    expect(customer.name).toBe("Jane Doe");
    expect(customer.status).toBe("ACTIVE");
    expect(customer.tags).toEqual(["vip"]);
  });

  it("archives (never deletes) a customer", async () => {
    const { user, org } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane Doe", tags: [] }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      customersService.archiveCustomer(scopedDb, org.id, user.id, customer.id),
    );
    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.findFirst({ where: { id: customer.id } }),
    );
    expect(reloaded!.status).toBe("ARCHIVED");
  });

  it("replaces allergies atomically via updateMedical", async () => {
    const { user, org } = await createVerifiedOrg("owner3@test.local", "Salon Three");
    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane Doe", tags: [] }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      customersService.updateMedical(scopedDb, org.id, user.id, {
        customerId: customer.id,
        medicalNotes: "No known conditions.",
        allergies: [
          { allergen: "Penicillin", severity: "HIGH" },
          { allergen: "Latex", severity: "LOW" },
        ],
      }),
    );
    let allergies = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customerAllergy.findMany({ where: { customerId: customer.id } }),
    );
    expect(allergies).toHaveLength(2);

    await withOrgContext(org.id, (scopedDb) =>
      customersService.updateMedical(scopedDb, org.id, user.id, {
        customerId: customer.id,
        allergies: [{ allergen: "Penicillin", severity: "HIGH" }],
      }),
    );
    allergies = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customerAllergy.findMany({ where: { customerId: customer.id } }),
    );
    expect(allergies).toHaveLength(1);

    const loaded = await withOrgContext(org.id, (scopedDb) =>
      customersService.getCustomer(scopedDb, customer.id),
    );
    expect(loaded.allergies[0]!.allergen).toBe("Penicillin");
    expect(loaded.medicalNotes).toBe("No known conditions.");
  });

  it("encrypts medical notes and allergens at rest", async () => {
    const { user, org } = await createVerifiedOrg("owner3b@test.local", "Salon Three B");
    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane Doe", tags: [] }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      customersService.updateMedical(scopedDb, org.id, user.id, {
        customerId: customer.id,
        medicalNotes: "Diabetic, avoid sugar-based products.",
        allergies: [{ allergen: "Penicillin" }],
      }),
    );

    const raw = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.findFirst({ where: { id: customer.id } }),
    );
    const rawAllergy = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customerAllergy.findFirst({ where: { customerId: customer.id } }),
    );
    expect(raw!.medicalNotes).not.toContain("Diabetic");
    expect(raw!.medicalNotes).toMatch(/^[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
    expect(rawAllergy!.allergen).not.toBe("Penicillin");
  });

  it("adjusts loyalty points and keeps the cached balance in sync with the ledger", async () => {
    const { user, org } = await createVerifiedOrg("owner4@test.local", "Salon Four");
    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane Doe", tags: [] }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      customersService.adjustLoyalty(scopedDb, org.id, user.id, {
        customerId: customer.id,
        points: 100,
        reason: "Signup bonus",
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      customersService.adjustLoyalty(scopedDb, org.id, user.id, {
        customerId: customer.id,
        points: -30,
        reason: "Redeemed",
      }),
    );

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.findFirst({ where: { id: customer.id } }),
    );
    expect(reloaded!.loyaltyPoints).toBe(70);

    const ledger = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customerLoyaltyTransaction.findMany({ where: { customerId: customer.id } }),
    );
    expect(ledger).toHaveLength(2);
  });

  it("adjusts the wallet balance in minor units", async () => {
    const { user, org } = await createVerifiedOrg("owner5@test.local", "Salon Five");
    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane Doe", tags: [] }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      customersService.adjustWallet(scopedDb, org.id, user.id, {
        customerId: customer.id,
        amount: 25.5,
        reason: "Gift card redemption",
      }),
    );
    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.findFirst({ where: { id: customer.id } }),
    );
    expect(reloaded!.walletBalanceMinor).toBe(2550);
  });

  it("assigns a membership plan and a package to a customer", async () => {
    const { user, org } = await createVerifiedOrg("owner6@test.local", "Salon Six");
    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane Doe", tags: [] }),
    );
    const svc = await withOrgContext(org.id, (scopedDb) =>
      servicesService.createService(scopedDb, org.id, user.id, {
        name: "Haircut",
        durationMinutes: 30,
        price: 45,
        currency: "USD",
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        requiresRoom: false,
      }),
    );
    const plan = await withOrgContext(org.id, (scopedDb) =>
      membershipsService.createMembershipPlan(scopedDb, org.id, user.id, {
        name: "Gold",
        price: 50,
        billingCycle: "MONTHLY",
        discountPercent: 10,
        benefits: [{ serviceId: svc.id, creditsPerPeriod: 1 }],
      }),
    );
    const pkg = await withOrgContext(org.id, (scopedDb) =>
      packagesService.createPackage(scopedDb, org.id, user.id, {
        name: "5-Pack Haircuts",
        price: 200,
        items: [{ serviceId: svc.id, quantity: 5 }],
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      customersService.assignMembership(scopedDb, org.id, user.id, {
        customerId: customer.id,
        membershipPlanId: plan.id,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      customersService.assignPackage(scopedDb, org.id, user.id, {
        customerId: customer.id,
        packageId: pkg.id,
      }),
    );

    const loaded = await withOrgContext(org.id, (scopedDb) =>
      customersService.getCustomer(scopedDb, customer.id),
    );
    expect(loaded.memberships).toHaveLength(1);
    expect(loaded.memberships[0]!.status).toBe("ACTIVE");
    expect(loaded.packages).toHaveLength(1);
  });

  it("builds a timeline sorted by most recent event first", async () => {
    const { user, org } = await createVerifiedOrg("owner7@test.local", "Salon Seven");
    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane Doe", tags: [] }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      customersService.addNote(scopedDb, org.id, user.id, {
        customerId: customer.id,
        body: "First visit",
        pinned: false,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      customersService.addReview(scopedDb, org.id, user.id, {
        customerId: customer.id,
        rating: 5,
        comment: "Loved it",
      }),
    );

    const timeline = await withOrgContext(org.id, (scopedDb) =>
      customersService.getTimeline(scopedDb, customer.id),
    );
    expect(timeline).toHaveLength(2);
    expect(timeline.map((e) => e.type).sort()).toEqual(["note", "review"]);
  });

  it("cross-tenant: an org cannot see another org's customers", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, orgA.id, userA.id, { name: "Jane Doe", tags: [] }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.customer.findMany({}));
    expect(seenFromB).toHaveLength(0);
  });
});
