import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import { hashToken } from "@/lib/crypto";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as apiKeysService from "../service";
import { authenticateApiKey } from "@/server/api-auth";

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

describe("api keys service (phase 16)", () => {
  beforeEach(async () => {
    await db.apiKey.deleteMany({});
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

  it("creates a key, returns the raw key once, and stores only its hash", async () => {
    const { user, org } = await createFixture("owner1@test.local", "Salon One");
    const created = await withOrgContext(org.id, (scopedDb) =>
      apiKeysService.createApiKey(scopedDb, org.id, user.id, { name: "Zapier" }),
    );
    expect(created.rawKey).toMatch(/^ao_live_/);
    expect(created.keyPrefix).toBe(created.rawKey.slice(0, 12));

    const row = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.apiKey.findFirstOrThrow({ where: { id: created.id } }),
    );
    expect(row.hashedKey).toBe(hashToken(created.rawKey));
    expect(row.hashedKey).not.toBe(created.rawKey);
  });

  it("authenticateApiKey resolves a valid raw key to its organization", async () => {
    const { user, org } = await createFixture("owner2@test.local", "Salon Two");
    const created = await withOrgContext(org.id, (scopedDb) =>
      apiKeysService.createApiKey(scopedDb, org.id, user.id, { name: "Integration" }),
    );

    const auth = await authenticateApiKey(created.rawKey);
    expect(auth).toMatchObject({
      organizationId: org.id,
      apiKeyId: created.id,
      createdByUserId: user.id,
    });
  });

  it("a revoked key no longer authenticates", async () => {
    const { user, org } = await createFixture("owner3@test.local", "Salon Three");
    const created = await withOrgContext(org.id, (scopedDb) =>
      apiKeysService.createApiKey(scopedDb, org.id, user.id, { name: "Old key" }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      apiKeysService.revokeApiKey(scopedDb, org.id, user.id, created.id),
    );

    expect(await authenticateApiKey(created.rawKey)).toBeNull();
  });

  it("an unknown key does not authenticate", async () => {
    expect(await authenticateApiKey("ao_live_not-a-real-key")).toBeNull();
  });

  it("cross-tenant: an org cannot see another org's keys", async () => {
    const { user, org: orgA } = await createFixture("ownerA@test.local", "Org A");
    await withOrgContext(orgA.id, (scopedDb) =>
      apiKeysService.createApiKey(scopedDb, orgA.id, user.id, { name: "A's key" }),
    );
    const { org: orgB } = await createFixture("ownerB@test.local", "Org B");
    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      apiKeysService.listApiKeys(scopedDb),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
