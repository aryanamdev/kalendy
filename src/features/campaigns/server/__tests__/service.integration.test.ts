import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as customersService from "@/features/customers/server/service";
import * as campaignsService from "../service";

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
  return { user: verifiedUser, org };
}

describe("campaigns service (phase 10)", () => {
  beforeEach(async () => {
    await db.campaignRecipient.deleteMany({});
    await db.campaign.deleteMany({});
    await db.customerCommunication.deleteMany({});
    await db.customer.deleteMany({});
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

  it("resolves an ALL audience to every active customer and a TAG audience to a filtered subset", async () => {
    const { user, org } = await createFixture("owner1@test.local", "Salon One");
    await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane", tags: ["vip"] }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Bob", tags: [] }),
    );

    const allCampaign = await withOrgContext(org.id, (scopedDb) =>
      campaignsService.createCampaign(scopedDb, org.id, user.id, {
        name: "Newsletter",
        channel: "EMAIL",
        audienceType: "ALL",
        subject: "Hi {{name}}",
        body: "Hello {{name}}!",
      }),
    );
    const allPreview = await withOrgContext(org.id, (scopedDb) =>
      campaignsService.previewAudience(scopedDb, { audienceType: "ALL" }),
    );
    expect(allPreview.count).toBe(2);

    const tagPreview = await withOrgContext(org.id, (scopedDb) =>
      campaignsService.previewAudience(scopedDb, { audienceType: "TAG", audienceTag: "vip" }),
    );
    expect(tagPreview.count).toBe(1);
    expect(tagPreview.sample).toEqual(["Jane"]);
    void allCampaign;
  });

  it("sends an email campaign, records a CampaignRecipient and a CustomerCommunication, and interpolates the template", async () => {
    const { user, org } = await createFixture("owner2@test.local", "Salon Two");
    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, {
        name: "Jane",
        email: "jane@test.local",
        tags: [],
      }),
    );
    const campaign = await withOrgContext(org.id, (scopedDb) =>
      campaignsService.createCampaign(scopedDb, org.id, user.id, {
        name: "Welcome",
        channel: "EMAIL",
        audienceType: "ALL",
        subject: "Hi {{name}}",
        body: "Hello {{name}}, you have {{loyaltyPoints}} points.",
      }),
    );

    const sent = await withOrgContext(org.id, (scopedDb) =>
      campaignsService.sendCampaign(scopedDb, org.id, user.id, campaign.id),
    );
    expect(sent.status).toBe("SENT");
    expect(sent.sentCount).toBe(1);
    expect(sent.failedCount).toBe(0);

    const recipients = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.campaignRecipient.findMany({ where: { campaignId: campaign.id } }),
    );
    expect(recipients).toHaveLength(1);
    expect(recipients[0]!.status).toBe("SENT");
    expect(recipients[0]!.customerId).toBe(customer.id);

    const comms = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customerCommunication.findMany({ where: { customerId: customer.id } }),
    );
    expect(comms).toHaveLength(1);
    expect(comms[0]!.body).toBe("Hello Jane, you have 0 points.");
    expect(comms[0]!.direction).toBe("OUTBOUND");
  });

  it("records a FAILED recipient (not a thrown error) when a customer lacks the channel's contact info", async () => {
    const { user, org } = await createFixture("owner3@test.local", "Salon Three");
    await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, {
        name: "No Email Customer",
        tags: [],
      }),
    );
    const campaign = await withOrgContext(org.id, (scopedDb) =>
      campaignsService.createCampaign(scopedDb, org.id, user.id, {
        name: "Blast",
        channel: "EMAIL",
        audienceType: "ALL",
        subject: "Hi",
        body: "Hello!",
      }),
    );

    const sent = await withOrgContext(org.id, (scopedDb) =>
      campaignsService.sendCampaign(scopedDb, org.id, user.id, campaign.id),
    );
    expect(sent.sentCount).toBe(0);
    expect(sent.failedCount).toBe(1);

    const recipients = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.campaignRecipient.findMany({ where: { campaignId: campaign.id } }),
    );
    expect(recipients[0]!.status).toBe("FAILED");
    expect(recipients[0]!.error).toMatch(/no email on file/i);
  });

  it("resolves an INACTIVE_DAYS audience to customers with no recent appointment", async () => {
    const { user, org } = await createFixture("owner4@test.local", "Salon Four");
    await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, {
        name: "Never Booked",
        tags: [],
      }),
    );
    const preview = await withOrgContext(org.id, (scopedDb) =>
      campaignsService.previewAudience(scopedDb, {
        audienceType: "INACTIVE_DAYS",
        audienceInactiveDays: 30,
      }),
    );
    expect(preview.count).toBe(1);
    expect(preview.sample).toEqual(["Never Booked"]);
  });

  it("rejects sending a campaign twice, and rejects deleting a sent campaign", async () => {
    const { user, org } = await createFixture("owner5@test.local", "Salon Five");
    await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, {
        name: "Jane",
        email: "jane@test.local",
        tags: [],
      }),
    );
    const campaign = await withOrgContext(org.id, (scopedDb) =>
      campaignsService.createCampaign(scopedDb, org.id, user.id, {
        name: "Once",
        channel: "EMAIL",
        audienceType: "ALL",
        subject: "Hi",
        body: "Hello!",
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      campaignsService.sendCampaign(scopedDb, org.id, user.id, campaign.id),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        campaignsService.sendCampaign(scopedDb, org.id, user.id, campaign.id),
      ),
    ).rejects.toThrow(/already sent/i);

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        campaignsService.deleteCampaign(scopedDb, org.id, user.id, campaign.id),
      ),
    ).rejects.toThrow(/history, not deletable/i);
  });

  it("cross-tenant: an org cannot see another org's campaigns", async () => {
    const fixtureA = await createFixture("ownerA@test.local", "Org A");
    const { org: orgB } = await createFixture("ownerB@test.local", "Org B");
    await withOrgContext(fixtureA.org.id, (scopedDb) =>
      campaignsService.createCampaign(scopedDb, fixtureA.org.id, fixtureA.user.id, {
        name: "A's campaign",
        channel: "EMAIL",
        audienceType: "ALL",
        subject: "Hi",
        body: "Hello!",
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.campaign.findMany({}));
    expect(seenFromB).toHaveLength(0);
  });
});
