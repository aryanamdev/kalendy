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
import type { AiProvider, GenerateParams } from "@/server/ai";
import * as aiService from "../service";

const TODAY = new Date().toISOString().slice(0, 10);

class FakeAiProvider implements AiProvider {
  lastParams: GenerateParams | null = null;
  async generate(params: GenerateParams): Promise<string> {
    this.lastParams = params;
    return "Fake AI response.";
  }
}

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

describe("ai service (phase 12)", () => {
  beforeEach(async () => {
    await db.orderPayment.deleteMany({});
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

  it("generateBusinessInsights assembles the analytics numbers into the prompt and returns the provider's response", async () => {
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

    const fake = new FakeAiProvider();
    const result = await withOrgContext(org.id, (scopedDb) =>
      aiService.generateBusinessInsights(
        scopedDb,
        { locationId: location.id, from: TODAY, to: TODAY },
        fake,
      ),
    );
    expect(result).toBe("Fake AI response.");
    expect(fake.lastParams?.prompt).toContain("$50.00");
    expect(fake.lastParams?.prompt).toContain("Haircut");
  });

  it("generateCustomerSummary persists the result to Customer.aiSummary and excludes medical data from the prompt", async () => {
    const { user, org, customer } = await createFixture("owner2@test.local", "Salon Two");
    await withOrgContext(org.id, (scopedDb) =>
      customersService.updateMedical(scopedDb, org.id, user.id, {
        customerId: customer.id,
        medicalNotes: "Highly sensitive medical detail that must never reach a third-party API.",
        allergies: [],
      }),
    );

    const fake = new FakeAiProvider();
    const summary = await withOrgContext(org.id, (scopedDb) =>
      aiService.generateCustomerSummary(
        scopedDb,
        org.id,
        user.id,
        { customerId: customer.id },
        fake,
      ),
    );
    expect(summary).toBe("Fake AI response.");
    expect(fake.lastParams?.prompt).not.toContain("sensitive medical detail");

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.findFirstOrThrow({ where: { id: customer.id } }),
    );
    expect(reloaded.aiSummary).toBe("Fake AI response.");
  });

  it("suggestCampaignMessage returns the provider's draft without touching the database", async () => {
    const fake = new FakeAiProvider();
    const draft = await aiService.suggestCampaignMessage(
      { name: "Spring Sale", channel: "EMAIL", audienceType: "ALL" },
      fake,
    );
    expect(draft).toBe("Fake AI response.");
    expect(fake.lastParams?.prompt).toContain("Spring Sale");
  });

  it("fails cleanly with PRECONDITION_FAILED when no AI provider is configured (this test environment)", async () => {
    const { org, location } = await createFixture("owner3@test.local", "Salon Three");
    await expect(
      withOrgContext(org.id, (scopedDb) =>
        aiService.generateBusinessInsights(scopedDb, {
          locationId: location.id,
          from: TODAY,
          to: TODAY,
        }),
      ),
    ).rejects.toThrow(/AI isn't configured/i);
  });

  it("suggestReply assembles the thread history oldest-first into the prompt", async () => {
    const { org, customer } = await createFixture("owner4@test.local", "Salon Four");
    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customerCommunication.createMany({
        data: [
          {
            organizationId: org.id,
            customerId: customer.id,
            channel: "EMAIL",
            direction: "OUTBOUND",
            body: "First message",
            occurredAt: new Date(Date.now() - 60000),
          },
          {
            organizationId: org.id,
            customerId: customer.id,
            channel: "EMAIL",
            direction: "INBOUND",
            body: "Second message, the reply",
            occurredAt: new Date(),
          },
        ],
      }),
    );

    const fake = new FakeAiProvider();
    const draft = await withOrgContext(org.id, (scopedDb) =>
      aiService.suggestReply(scopedDb, { customerId: customer.id }, fake),
    );
    expect(draft).toBe("Fake AI response.");
    const firstIndex = fake.lastParams!.prompt.indexOf("First message");
    const secondIndex = fake.lastParams!.prompt.indexOf("Second message");
    expect(firstIndex).toBeGreaterThan(-1);
    expect(secondIndex).toBeGreaterThan(firstIndex);
  });
});
