import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as customersService from "@/features/customers/server/service";
import * as inboxService from "../service";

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
    const customer = await customersService.createCustomer(scopedDb, org.id, verifiedUser.id, {
      name: "Jane Doe",
      email: "jane@test.local",
      phone: "+15550001111",
      tags: [],
    });
    return { user: verifiedUser, org, customer };
  });
}

describe("inbox service (phase 13)", () => {
  beforeEach(async () => {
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

  it("sends an email and persists a read, non-internal communication row", async () => {
    const { user, org, customer } = await createFixture("owner1@test.local", "Salon One");
    const sent = await withOrgContext(org.id, (scopedDb) =>
      inboxService.sendMessage(scopedDb, org.id, user.id, {
        customerId: customer.id,
        channel: "EMAIL",
        subject: "Hi",
        body: "Hello there!",
        isInternalNote: false,
      }),
    );
    expect(sent.direction).toBe("OUTBOUND");
    expect(sent.isInternalNote).toBe(false);
    expect(sent.isRead).toBe(true);
  });

  it("interpolates {{name}} in the subject and body before sending and persisting", async () => {
    const { user, org, customer } = await createFixture("owner1b@test.local", "Salon One B");
    const sent = await withOrgContext(org.id, (scopedDb) =>
      inboxService.sendMessage(scopedDb, org.id, user.id, {
        customerId: customer.id,
        channel: "EMAIL",
        subject: "Hi {{name}}",
        body: "Hello {{name}}, thanks for reaching out!",
        isInternalNote: false,
      }),
    );
    expect(sent.subject).toBe("Hi Jane Doe");
    expect(sent.body).toBe("Hello Jane Doe, thanks for reaching out!");
  });

  it("rejects sending EMAIL to a customer with no email on file", async () => {
    const { user, org } = await createFixture("owner2@test.local", "Salon Two");
    const noEmailCustomer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "No Email", tags: [] }),
    );
    await expect(
      withOrgContext(org.id, (scopedDb) =>
        inboxService.sendMessage(scopedDb, org.id, user.id, {
          customerId: noEmailCustomer.id,
          channel: "EMAIL",
          subject: "Hi",
          body: "Hello!",
          isInternalNote: false,
        }),
      ),
    ).rejects.toThrow(/no email on file/i);
  });

  it("an internal note is recorded as isInternalNote without requiring contact info", async () => {
    const { user, org } = await createFixture("owner3@test.local", "Salon Three");
    const noContactCustomer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "No Contact", tags: [] }),
    );
    const note = await withOrgContext(org.id, (scopedDb) =>
      inboxService.sendMessage(scopedDb, org.id, user.id, {
        customerId: noContactCustomer.id,
        channel: "EMAIL",
        body: "Called and left a voicemail.",
        isInternalNote: true,
      }),
    );
    expect(note.isInternalNote).toBe(true);
  });

  it("assigns a thread and lists it filtered by assignee", async () => {
    const { user, org, customer } = await createFixture("owner4@test.local", "Salon Four");
    const sent = await withOrgContext(org.id, (scopedDb) =>
      inboxService.sendMessage(scopedDb, org.id, user.id, {
        customerId: customer.id,
        channel: "EMAIL",
        subject: "Hi",
        body: "Hello!",
        isInternalNote: false,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      inboxService.assignThread(scopedDb, org.id, user.id, {
        communicationId: sent.id,
        assignedToUserId: user.id,
      }),
    );

    const assignedToMe = await withOrgContext(org.id, (scopedDb) =>
      inboxService.listInbox(scopedDb, { assignedToUserId: user.id }),
    );
    expect(assignedToMe).toHaveLength(1);
    expect(assignedToMe[0]!.id).toBe(sent.id);
  });

  it("markRead flips an unread row to read", async () => {
    const { org, customer } = await createFixture("owner5@test.local", "Salon Five");
    const logged = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customerCommunication.create({
        data: {
          organizationId: org.id,
          customerId: customer.id,
          channel: "EMAIL",
          direction: "INBOUND",
          body: "A reply, logged manually.",
          isRead: false,
        },
      }),
    );
    const unread = await withOrgContext(org.id, (scopedDb) =>
      inboxService.listInbox(scopedDb, { unreadOnly: true }),
    );
    expect(unread).toHaveLength(1);

    await withOrgContext(org.id, (scopedDb) => inboxService.markRead(scopedDb, logged.id));
    const unreadAfter = await withOrgContext(org.id, (scopedDb) =>
      inboxService.listInbox(scopedDb, { unreadOnly: true }),
    );
    expect(unreadAfter).toHaveLength(0);
  });

  it("cross-tenant: an org cannot see another org's inbox", async () => {
    const fixtureA = await createFixture("ownerA@test.local", "Org A");
    const { org: orgB } = await createFixture("ownerB@test.local", "Org B");
    await withOrgContext(fixtureA.org.id, (scopedDb) =>
      inboxService.sendMessage(scopedDb, fixtureA.org.id, fixtureA.user.id, {
        customerId: fixtureA.customer.id,
        channel: "EMAIL",
        subject: "Hi",
        body: "Hello!",
        isInternalNote: false,
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      inboxService.listInbox(scopedDb, {}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
