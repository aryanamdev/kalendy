import { TRPCError } from "@trpc/server";
import { db } from "@/server/db/client";
import { withOrgContext, withInviteTokenLookupContext } from "@/server/db/org-context";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { notifyOrgMember, sendEmailJob, sendPushJob, type PushJob } from "@/server/notify";
import { emailProvider } from "@/server/email";
import { inviteTemplate } from "@/server/email/templates/invite";
import { generateToken, hashToken } from "@/lib/crypto";
import { getAppUrl } from "@/lib/app-url";
import { inviteRateLimiter } from "@/lib/rate-limit";
import type { z } from "zod";
import type { listMembersSchema, inviteMemberSchema, updateMemberRoleSchema } from "../schemas";

type ListMembersInput = z.infer<typeof listMembersSchema>;
type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function listMembers(scopedDb: TenantScopedClient, input: ListMembersInput) {
  const members = await scopedDb.organizationMember.findMany({
    where: {
      status: { in: ["ACTIVE", "SUSPENDED"] },
      ...(input.search
        ? {
            user: {
              OR: [
                { name: { contains: input.search, mode: "insensitive" } },
                { email: { contains: input.search, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    },
    include: { user: true, role: true },
    orderBy: { joinedAt: "asc" },
    take: input.limit + 1,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
  });

  let nextCursor: string | undefined;
  if (members.length > input.limit) {
    nextCursor = members.pop()!.id;
  }

  const invites = await scopedDb.organizationInvite.findMany({
    where: { status: "PENDING" },
    include: { role: true },
    orderBy: { createdAt: "desc" },
  });

  return { members, invites, nextCursor };
}

export async function inviteMember(
  scopedDb: TenantScopedClient,
  organization: { id: string; name: string },
  inviter: { id: string; name: string },
  input: InviteMemberInput,
) {
  if (!inviteRateLimiter.consume(organization.id)) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many invites sent recently. Try again in a bit.",
    });
  }

  const role = await scopedDb.role.findFirst({ where: { id: input.roleId } });
  if (!role) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Role not found." });
  }
  if (role.isOwnerRole) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Ownership can only change hands via Transfer Ownership.",
    });
  }

  const existingMember = await scopedDb.organizationMember.findFirst({
    where: { user: { email: input.email }, status: "ACTIVE" },
  });
  if (existingMember) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This person is already a member of this organization.",
    });
  }

  const rawToken = generateToken();
  const invite = await scopedDb.organizationInvite.upsert({
    where: { organizationId_email: { organizationId: organization.id, email: input.email } },
    create: {
      organizationId: organization.id,
      email: input.email,
      roleId: input.roleId,
      tokenHash: hashToken(rawToken),
      invitedByUserId: inviter.id,
      status: "PENDING",
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    },
    update: {
      roleId: input.roleId,
      tokenHash: hashToken(rawToken),
      invitedByUserId: inviter.id,
      status: "PENDING",
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    },
  });

  await recordAudit(scopedDb, {
    organizationId: organization.id,
    actorUserId: inviter.id,
    action: "member.invited",
    entityType: "OrganizationInvite",
    entityId: invite.id,
    after: { email: input.email, roleId: input.roleId },
  });

  const { subject, html, text } = inviteTemplate({
    organizationName: organization.name,
    inviterName: inviter.name,
    acceptUrl: `${getAppUrl()}/invite/${rawToken}`,
  });
  await emailProvider.send({ to: input.email, subject, html, text });

  return invite;
}

export async function revokeInvite(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  inviteId: string,
) {
  const invite = await scopedDb.organizationInvite.findFirst({ where: { id: inviteId } });
  if (!invite || invite.status !== "PENDING") {
    throw new TRPCError({ code: "NOT_FOUND", message: "Invite not found." });
  }

  await scopedDb.organizationInvite.update({
    where: { id: inviteId },
    data: { status: "REVOKED" },
  });
  await recordAudit(scopedDb, {
    organizationId,
    actorUserId,
    action: "member.invite_revoked",
    entityType: "OrganizationInvite",
    entityId: inviteId,
  });
}

export async function acceptInvite(
  user: { id: string; email: string },
  sessionToken: string,
  rawToken: string,
) {
  const tokenHash = hashToken(rawToken);
  const invite = await withInviteTokenLookupContext(tokenHash, (tx) =>
    tx.organizationInvite.findUnique({ where: { tokenHash } }),
  );
  if (!invite) {
    throw new TRPCError({ code: "NOT_FOUND", message: "This invite link is invalid." });
  }
  if (
    invite.status === "EXPIRED" ||
    (invite.status === "PENDING" && invite.expiresAt < new Date())
  ) {
    if (invite.status !== "EXPIRED") {
      await withOrgContext(invite.organizationId, (scopedDb) =>
        scopedDb.organizationInvite.update({
          where: { id: invite.id },
          data: { status: "EXPIRED" },
        }),
      );
    }
    throw new TRPCError({ code: "BAD_REQUEST", message: "This invite has expired." });
  }
  if (invite.status !== "PENDING") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "This invite is no longer valid." });
  }
  if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This invite is for a different email address.",
    });
  }

  const pushJobs: PushJob[] = [];
  const organization = await withOrgContext(invite.organizationId, async (scopedDb) => {
    const existing = await scopedDb.organizationMember.findFirst({ where: { userId: user.id } });
    if (existing) {
      await scopedDb.organizationMember.update({
        where: { id: existing.id },
        data: { status: "ACTIVE", roleId: invite.roleId, removedAt: null },
      });
    } else {
      await scopedDb.organizationMember.create({
        data: {
          organizationId: invite.organizationId,
          userId: user.id,
          roleId: invite.roleId,
          invitedByUserId: invite.invitedByUserId,
          status: "ACTIVE",
        },
      });
    }
    await scopedDb.organizationInvite.update({
      where: { id: invite.id },
      data: { status: "ACCEPTED" },
    });
    await recordAudit(scopedDb, {
      organizationId: invite.organizationId,
      actorUserId: user.id,
      action: "member.joined",
      entityType: "OrganizationMember",
      entityId: user.id,
    });

    const admins = await scopedDb.organizationMember.findMany({
      where: {
        status: "ACTIVE",
        role: { OR: [{ isOwnerRole: true }, { name: "Admin" }] },
        userId: { not: user.id },
      },
      select: { userId: true },
    });
    const org = await scopedDb.organization.findUniqueOrThrow({
      where: { id: invite.organizationId },
    });
    for (const admin of admins) {
      const { push } = await notifyOrgMember(scopedDb, {
        userId: admin.userId,
        organizationId: invite.organizationId,
        category: "member.joined",
        title: "New team member",
        body: `${user.email} joined ${org.name}.`,
        linkUrl: "/team",
      });
      if (push) pushJobs.push(push);
    }
    return org;
  });

  await db.session.update({
    where: { sessionToken },
    data: { activeOrganizationId: organization.id },
  });
  await Promise.all(pushJobs.map(sendPushJob));
  return organization;
}

export async function updateMemberRole(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateMemberRoleInput,
) {
  const member = await scopedDb.organizationMember.findFirst({
    where: { id: input.memberId },
    include: { role: true, user: true },
  });
  if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "Member not found." });
  if (member.role.isOwnerRole) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Change ownership via Transfer Ownership, not a role edit.",
    });
  }

  const newRole = await scopedDb.role.findFirst({ where: { id: input.roleId } });
  if (!newRole) throw new TRPCError({ code: "NOT_FOUND", message: "Role not found." });
  if (newRole.isOwnerRole) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Ownership can only change hands via Transfer Ownership.",
    });
  }

  const { email, push } = await scopedDb.$transaction(async (tx) => {
    await tx.organizationMember.update({ where: { id: member.id }, data: { roleId: newRole.id } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "member.role_changed",
      entityType: "OrganizationMember",
      entityId: member.id,
      before: { roleId: member.roleId },
      after: { roleId: newRole.id },
    });
    return notifyOrgMember(tx, {
      userId: member.userId,
      organizationId,
      category: "member.role_changed",
      title: "Your role changed",
      body: `Your role is now ${newRole.name}.`,
      linkUrl: "/team",
    });
  });
  await Promise.all([sendEmailJob(email), sendPushJob(push)]);
}

export async function removeMember(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  memberId: string,
) {
  const member = await scopedDb.organizationMember.findFirst({
    where: { id: memberId },
    include: { role: true, user: true },
  });
  if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "Member not found." });
  if (member.role.isOwnerRole) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "The Owner cannot be removed." });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.organizationMember.update({
      where: { id: member.id },
      data: { status: "REMOVED", removedAt: new Date() },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "member.removed",
      entityType: "OrganizationMember",
      entityId: member.id,
    });
  });

  await db.session.updateMany({
    where: { userId: member.userId, activeOrganizationId: organizationId },
    data: { activeOrganizationId: null },
  });
}

export async function transferOwnership(
  scopedDb: TenantScopedClient,
  organizationId: string,
  currentOwnerUserId: string,
  targetMemberId: string,
) {
  const [currentOwner, target, adminRole] = await Promise.all([
    scopedDb.organizationMember.findFirst({
      where: { userId: currentOwnerUserId },
      include: { role: true },
    }),
    scopedDb.organizationMember.findFirst({
      where: { id: targetMemberId, status: "ACTIVE" },
      include: { role: true, user: true },
    }),
    scopedDb.role.findFirst({ where: { name: "Admin", isSystem: true } }),
  ]);

  if (!currentOwner || !currentOwner.role.isOwnerRole) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only the current Owner can transfer ownership.",
    });
  }
  if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Member not found." });
  if (target.id === currentOwner.id) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "You already own this organization." });
  }
  if (!adminRole) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Admin role missing." });
  }

  const jobs = await scopedDb.$transaction(async (tx) => {
    await tx.organizationMember.update({
      where: { id: target.id },
      data: { roleId: currentOwner.roleId },
    });
    await tx.organizationMember.update({
      where: { id: currentOwner.id },
      data: { roleId: adminRole.id },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId: currentOwnerUserId,
      action: "ownership.transferred",
      entityType: "OrganizationMember",
      entityId: target.id,
      before: { ownerUserId: currentOwnerUserId },
      after: { ownerUserId: target.userId },
    });

    return Promise.all([
      notifyOrgMember(tx, {
        userId: target.userId,
        organizationId,
        category: "ownership.transferred",
        title: "You're now the Owner",
        body: "Ownership of this organization was transferred to you.",
        linkUrl: "/team",
      }),
      notifyOrgMember(tx, {
        userId: currentOwnerUserId,
        organizationId,
        category: "ownership.transferred",
        title: "Ownership transferred",
        body: `You transferred ownership to ${target.user.name}.`,
        linkUrl: "/team",
      }),
    ]);
  });

  await Promise.all([
    ...jobs.map((j) => sendEmailJob(j.email)),
    ...jobs.map((j) => sendPushJob(j.push)),
  ]);
}
