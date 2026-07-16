import { z } from "zod";

export const listMembersSchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
});

export const inviteMemberSchema = z.object({
  email: z.email().max(255),
  roleId: z.uuid(),
});

export const acceptInviteSchema = z.object({
  token: z.string().min(1),
});

export const revokeInviteSchema = z.object({
  inviteId: z.uuid(),
});

export const updateMemberRoleSchema = z.object({
  memberId: z.uuid(),
  roleId: z.uuid(),
});

export const removeMemberSchema = z.object({
  memberId: z.uuid(),
});

export const transferOwnershipSchema = z.object({
  memberId: z.uuid(),
});
