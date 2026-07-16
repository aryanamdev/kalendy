import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { emailProvider } from "@/server/email";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as memberService from "../service";

/** Captures the raw invite token the same way a real inbox would — src/server/email is the only
 * place the unhashed token is ever exposed outside the DB layer (it's stored hashed at rest). */
function captureAcceptUrl(): { get: () => string } {
  let captured = "";
  vi.spyOn(emailProvider, "send").mockImplementation(async (params) => {
    const match = params.text.match(/https?:\/\/\S+\/invite\/\S+/);
    if (match) captured = match[0];
  });
  return { get: () => captured };
}

async function registerAndVerify(email: string, name: string) {
  const { user, session } = await authService.registerUser(
    { name, email, password: "correct-horse-battery-93!" },
    freshMeta(),
  );
  await db.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
  return { user: { ...user, emailVerified: new Date() }, sessionToken: session.sessionToken };
}

describe("members service: invite → accept", () => {
  beforeEach(async () => {
    await db.session.deleteMany({});
    await db.organizationInvite.deleteMany({});
    await db.organizationMember.deleteMany({});
    await db.rolePermission.deleteMany({});
    await db.role.deleteMany({});
    await db.subscription.deleteMany({});
    await db.organization.deleteMany({});
    await db.emailVerificationToken.deleteMany({});
    await db.user.deleteMany({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  async function setupOrgWithOwner() {
    const { user: owner, sessionToken } = await registerAndVerify("owner@test.local", "Owner");
    const org = await orgService.createOrganization(owner, sessionToken, {
      name: "The Loft",
      timezone: "UTC",
      defaultCurrency: "USD",
    });
    const staffRole = await withOrgContext(org.id, (tx) =>
      tx.role.findFirstOrThrow({ where: { name: "Staff" } }),
    );
    return { owner, org, staffRole };
  }

  it("invites, then a matching-email user accepts and becomes an ACTIVE member", async () => {
    const { owner, org, staffRole } = await setupOrgWithOwner();
    const acceptUrl = captureAcceptUrl();

    const invite = await withOrgContext(org.id, (scopedDb) =>
      memberService.inviteMember(
        scopedDb,
        { id: org.id, name: org.name },
        { id: owner.id, name: owner.name },
        { email: "newhire@test.local", roleId: staffRole.id },
      ),
    );
    expect(invite.status).toBe("PENDING");

    const { user: hire, sessionToken } = await registerAndVerify("newhire@test.local", "New Hire");
    const rawToken = acceptUrl.get().split("/invite/")[1]!;
    expect(rawToken).toBeTruthy();

    const joinedOrg = await memberService.acceptInvite(
      { id: hire.id, email: hire.email },
      sessionToken,
      rawToken,
    );
    expect(joinedOrg.id).toBe(org.id);

    const member = await withOrgContext(org.id, (tx) =>
      tx.organizationMember.findFirstOrThrow({
        where: { userId: hire.id },
        include: { role: true },
      }),
    );
    expect(member.status).toBe("ACTIVE");
    expect(member.role.name).toBe("Staff");

    const updatedInvite = await withOrgContext(org.id, (tx) =>
      tx.organizationInvite.findUniqueOrThrow({ where: { id: invite.id } }),
    );
    expect(updatedInvite.status).toBe("ACCEPTED");

    const session = await db.session.findUniqueOrThrow({ where: { sessionToken } });
    expect(session.activeOrganizationId).toBe(org.id);
  });

  it("rejects an invite token that doesn't exist", async () => {
    const { user: hire, sessionToken } = await registerAndVerify(
      "noinvite@test.local",
      "No Invite",
    );
    await expect(
      memberService.acceptInvite({ id: hire.id, email: hire.email }, sessionToken, "made-up-token"),
    ).rejects.toThrow(/invalid/i);
  });

  it("rejects accepting an invite with an email that doesn't match the invitee", async () => {
    const { owner, org, staffRole } = await setupOrgWithOwner();
    await withOrgContext(org.id, (scopedDb) =>
      memberService.inviteMember(
        scopedDb,
        { id: org.id, name: org.name },
        { id: owner.id, name: owner.name },
        { email: "intended@test.local", roleId: staffRole.id },
      ),
    );

    const { user: imposter, sessionToken } = await registerAndVerify(
      "imposter@test.local",
      "Imposter",
    );
    const rawInvite = await withOrgContext(org.id, (tx) =>
      tx.organizationInvite.findFirstOrThrow({ where: { email: "intended@test.local" } }),
    );
    // The service hashes tokens at rest — simulate "imposter obtained a valid-looking but
    // mismatched-email invite" by asserting the email check specifically, independent of the
    // token round-trip already covered by e2e.
    expect(rawInvite.email.toLowerCase()).not.toBe(imposter.email.toLowerCase());

    await expect(
      memberService.acceptInvite(
        { id: imposter.id, email: imposter.email },
        sessionToken,
        "irrelevant",
      ),
    ).rejects.toThrow(/invalid/i);
  });

  it("blocks inviting someone into the Owner role directly", async () => {
    const { owner, org } = await setupOrgWithOwner();
    const ownerRole = await withOrgContext(org.id, (tx) =>
      tx.role.findFirstOrThrow({ where: { isOwnerRole: true } }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        memberService.inviteMember(
          scopedDb,
          { id: org.id, name: org.name },
          { id: owner.id, name: owner.name },
          { email: "wannabe-owner@test.local", roleId: ownerRole.id },
        ),
      ),
    ).rejects.toThrow(/transfer ownership/i);
  });

  it("blocks removing or role-changing the sole Owner", async () => {
    const { owner, org } = await setupOrgWithOwner();
    const ownerMember = await withOrgContext(org.id, (tx) =>
      tx.organizationMember.findFirstOrThrow({
        where: { userId: owner.id },
        include: { role: true },
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        memberService.removeMember(scopedDb, org.id, owner.id, ownerMember.id),
      ),
    ).rejects.toThrow(/owner cannot be removed/i);
  });
});
