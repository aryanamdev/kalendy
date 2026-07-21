import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as customersService from "@/features/customers/server/service";
import * as automationService from "../service";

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

describe("automation service (phase 14)", () => {
  beforeEach(async () => {
    await db.workflowRun.deleteMany({});
    await db.workflowAction.deleteMany({});
    await db.workflow.deleteMany({});
    await db.notification.deleteMany({});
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

  it("creates a workflow with ordered actions", async () => {
    const { user, org } = await createFixture("owner1@test.local", "Salon One");
    const workflow = await withOrgContext(org.id, (scopedDb) =>
      automationService.createWorkflow(scopedDb, org.id, user.id, {
        name: "Welcome new customers",
        triggerType: "CUSTOMER_CREATED",
        actions: [
          { actionType: "ADD_CUSTOMER_TAG", tag: "new" },
          { actionType: "NOTIFY_OWNER", message: "A new customer signed up." },
        ],
      }),
    );
    expect(workflow.actions).toHaveLength(2);
    expect(workflow.actions[0]!.actionType).toBe("ADD_CUSTOMER_TAG");
    expect(workflow.actions[1]!.actionType).toBe("NOTIFY_OWNER");
  });

  it("runs an active workflow's actions when its trigger fires and records a successful run", async () => {
    const { user, org } = await createFixture("owner2@test.local", "Salon Two");
    await withOrgContext(org.id, (scopedDb) =>
      automationService.createWorkflow(scopedDb, org.id, user.id, {
        name: "Tag new customers",
        triggerType: "CUSTOMER_CREATED",
        actions: [{ actionType: "ADD_CUSTOMER_TAG", tag: "new" }],
      }),
    );

    const created = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane Doe", tags: [] }),
    );
    const customer = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.findFirstOrThrow({ where: { id: created.id } }),
    );
    expect(customer.tags).toContain("new");

    const workflows = await withOrgContext(org.id, (scopedDb) =>
      automationService.listWorkflows(scopedDb),
    );
    const runs = await withOrgContext(org.id, (scopedDb) =>
      automationService.listRuns(scopedDb, workflows[0]!.id),
    );
    expect(runs).toHaveLength(1);
    expect(runs[0]!.actionResults).toEqual([{ actionType: "ADD_CUSTOMER_TAG", success: true }]);
  });

  it("a paused workflow does not run", async () => {
    const { user, org } = await createFixture("owner3@test.local", "Salon Three");
    const workflow = await withOrgContext(org.id, (scopedDb) =>
      automationService.createWorkflow(scopedDb, org.id, user.id, {
        name: "Tag new customers",
        triggerType: "CUSTOMER_CREATED",
        actions: [{ actionType: "ADD_CUSTOMER_TAG", tag: "new" }],
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      automationService.toggleWorkflow(scopedDb, org.id, user.id, workflow.id, false),
    );

    const customer = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "Jane Doe", tags: [] }),
    );
    expect(customer.tags).not.toContain("new");

    const runs = await withOrgContext(org.id, (scopedDb) =>
      automationService.listRuns(scopedDb, workflow.id),
    );
    expect(runs).toHaveLength(0);
  });

  it("records a failed action result instead of throwing, so one bad action doesn't block the rest", async () => {
    const { user, org } = await createFixture("owner4@test.local", "Salon Four");
    await withOrgContext(org.id, (scopedDb) =>
      automationService.createWorkflow(scopedDb, org.id, user.id, {
        name: "Message new customers",
        triggerType: "CUSTOMER_CREATED",
        actions: [
          { actionType: "SEND_CUSTOMER_MESSAGE", channel: "EMAIL", message: "Hi {{name}}!" },
          { actionType: "ADD_CUSTOMER_TAG", tag: "welcomed" },
        ],
      }),
    );

    // No email on file — the SEND_CUSTOMER_MESSAGE action will fail, the tag action should still run.
    const created = await withOrgContext(org.id, (scopedDb) =>
      customersService.createCustomer(scopedDb, org.id, user.id, { name: "No Email", tags: [] }),
    );
    const customer = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.customer.findFirstOrThrow({ where: { id: created.id } }),
    );
    expect(customer.tags).toContain("welcomed");

    const workflows = await withOrgContext(org.id, (scopedDb) =>
      automationService.listWorkflows(scopedDb),
    );
    const runs = await withOrgContext(org.id, (scopedDb) =>
      automationService.listRuns(scopedDb, workflows[0]!.id),
    );
    expect(runs).toHaveLength(1);
    const results = runs[0]!.actionResults as { actionType: string; success: boolean }[];
    expect(results[0]).toMatchObject({ actionType: "SEND_CUSTOMER_MESSAGE", success: false });
    expect(results[1]).toMatchObject({ actionType: "ADD_CUSTOMER_TAG", success: true });
  });

  it("cross-tenant: an org cannot see another org's workflows", async () => {
    const { user, org: orgA } = await createFixture("ownerA@test.local", "Org A");
    await withOrgContext(orgA.id, (scopedDb) =>
      automationService.createWorkflow(scopedDb, orgA.id, user.id, {
        name: "Org A workflow",
        triggerType: "CUSTOMER_CREATED",
        actions: [{ actionType: "ADD_CUSTOMER_TAG", tag: "new" }],
      }),
    );
    const { org: orgB } = await createFixture("ownerB@test.local", "Org B");
    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      automationService.listWorkflows(scopedDb),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
