import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as webhooksService from "../service";
import { dispatchWebhooks } from "@/server/webhooks/dispatch";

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

function startReceiver(): Promise<{
  url: string;
  requests: { body: string; headers: Record<string, string | string[] | undefined> }[];
  close: () => Promise<void>;
}> {
  const requests: { body: string; headers: Record<string, string | string[] | undefined> }[] = [];
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        requests.push({ body, headers: req.headers });
        res.writeHead(200).end("ok");
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

describe("webhooks service (phase 16)", () => {
  beforeEach(async () => {
    await db.webhookDelivery.deleteMany({});
    await db.webhookEndpoint.deleteMany({});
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

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects a private-host URL when not in dev", async () => {
    const { user, org } = await createFixture("owner1@test.local", "Salon One");
    vi.stubEnv("NODE_ENV", "production");
    await expect(
      withOrgContext(org.id, (scopedDb) =>
        webhooksService.createWebhook(scopedDb, org.id, user.id, {
          url: "http://localhost:9999/hook",
          eventTypes: ["CUSTOMER_CREATED"],
        }),
      ),
    ).rejects.toThrow(/can't be used for a webhook/i);
  });

  it("dispatches a signed POST to an active, subscribed endpoint and records a successful delivery", async () => {
    const { user, org } = await createFixture("owner2@test.local", "Salon Two");
    const receiver = await startReceiver();
    try {
      const endpoint = await withOrgContext(org.id, (scopedDb) =>
        webhooksService.createWebhook(scopedDb, org.id, user.id, {
          url: receiver.url,
          eventTypes: ["CUSTOMER_CREATED"],
        }),
      );

      await withOrgContext(org.id, (scopedDb) =>
        dispatchWebhooks(scopedDb, org.id, "CUSTOMER_CREATED", { customerId: "cust_123" }),
      );

      expect(receiver.requests).toHaveLength(1);
      const received = receiver.requests[0]!;
      const payload = JSON.parse(received.body);
      expect(payload).toMatchObject({
        event: "CUSTOMER_CREATED",
        data: { customerId: "cust_123" },
      });

      const expectedSignature = createHmac("sha256", endpoint.secret)
        .update(received.body)
        .digest("hex");
      expect(received.headers["x-appointmentos-signature"]).toBe(`sha256=${expectedSignature}`);

      const deliveries = await withOrgContext(org.id, (scopedDb) =>
        webhooksService.listDeliveries(scopedDb, endpoint.id),
      );
      expect(deliveries).toHaveLength(1);
      expect(deliveries[0]).toMatchObject({ success: true, statusCode: 200 });
    } finally {
      await receiver.close();
    }
  });

  it("does not fire for an event type the endpoint isn't subscribed to", async () => {
    const { user, org } = await createFixture("owner3@test.local", "Salon Three");
    const receiver = await startReceiver();
    try {
      await withOrgContext(org.id, (scopedDb) =>
        webhooksService.createWebhook(scopedDb, org.id, user.id, {
          url: receiver.url,
          eventTypes: ["ORDER_COMPLETED"],
        }),
      );
      await withOrgContext(org.id, (scopedDb) =>
        dispatchWebhooks(scopedDb, org.id, "CUSTOMER_CREATED", { customerId: "cust_123" }),
      );
      expect(receiver.requests).toHaveLength(0);
    } finally {
      await receiver.close();
    }
  });

  it("does not fire for a paused endpoint", async () => {
    const { user, org } = await createFixture("owner4@test.local", "Salon Four");
    const receiver = await startReceiver();
    try {
      const endpoint = await withOrgContext(org.id, (scopedDb) =>
        webhooksService.createWebhook(scopedDb, org.id, user.id, {
          url: receiver.url,
          eventTypes: ["CUSTOMER_CREATED"],
        }),
      );
      await withOrgContext(org.id, (scopedDb) =>
        webhooksService.toggleWebhook(scopedDb, org.id, user.id, {
          webhookEndpointId: endpoint.id,
          isActive: false,
        }),
      );
      await withOrgContext(org.id, (scopedDb) =>
        dispatchWebhooks(scopedDb, org.id, "CUSTOMER_CREATED", { customerId: "cust_123" }),
      );
      expect(receiver.requests).toHaveLength(0);
    } finally {
      await receiver.close();
    }
  });

  it("records a failed delivery instead of throwing when the endpoint is unreachable", async () => {
    const { user, org } = await createFixture("owner5@test.local", "Salon Five");
    const endpoint = await withOrgContext(org.id, (scopedDb) =>
      webhooksService.createWebhook(scopedDb, org.id, user.id, {
        url: "http://127.0.0.1:1", // nothing listens on port 1
        eventTypes: ["CUSTOMER_CREATED"],
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      dispatchWebhooks(scopedDb, org.id, "CUSTOMER_CREATED", { customerId: "cust_123" }),
    );

    const deliveries = await withOrgContext(org.id, (scopedDb) =>
      webhooksService.listDeliveries(scopedDb, endpoint.id),
    );
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]!.success).toBe(false);
  });
});
