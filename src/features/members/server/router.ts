import { createTRPCRouter, protectedProcedure, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  listMembersSchema,
  inviteMemberSchema,
  acceptInviteSchema,
  revokeInviteSchema,
  updateMemberRoleSchema,
  removeMemberSchema,
  transferOwnershipSchema,
} from "../schemas";

export const membersRouter = createTRPCRouter({
  list: permissionProcedure("members:view")
    .input(listMembersSchema)
    .query(async ({ input, ctx }) => {
      return service.listMembers(ctx.db, input);
    }),

  invite: permissionProcedure("members:invite")
    .input(inviteMemberSchema)
    .mutation(async ({ input, ctx }) => {
      return service.inviteMember(ctx.db, ctx.organization, ctx.user, input);
    }),

  acceptInvite: protectedProcedure.input(acceptInviteSchema).mutation(async ({ input, ctx }) => {
    const organization = await service.acceptInvite(
      ctx.user,
      ctx.session.sessionToken,
      input.token,
    );
    return { organization };
  }),

  revokeInvite: permissionProcedure("members:invite")
    .input(revokeInviteSchema)
    .mutation(async ({ input, ctx }) => {
      await service.revokeInvite(ctx.db, ctx.organization.id, ctx.user.id, input.inviteId);
      return { success: true as const };
    }),

  updateRole: permissionProcedure("members:update_role")
    .input(updateMemberRoleSchema)
    .mutation(async ({ input, ctx }) => {
      await service.updateMemberRole(ctx.db, ctx.organization.id, ctx.user.id, input);
      return { success: true as const };
    }),

  remove: permissionProcedure("members:remove")
    .input(removeMemberSchema)
    .mutation(async ({ input, ctx }) => {
      await service.removeMember(ctx.db, ctx.organization.id, ctx.user.id, input.memberId);
      return { success: true as const };
    }),

  transferOwnership: permissionProcedure("members:transfer_ownership")
    .input(transferOwnershipSchema)
    .mutation(async ({ input, ctx }) => {
      await service.transferOwnership(ctx.db, ctx.organization.id, ctx.user.id, input.memberId);
      return { success: true as const };
    }),
});
