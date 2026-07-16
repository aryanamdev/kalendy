import {
  createTRPCRouter,
  protectedProcedure,
  orgProcedure,
  permissionProcedure,
} from "@/server/api/trpc";
import * as service from "./service";
import {
  createOrganizationSchema,
  updateOrganizationSchema,
  switchActiveOrganizationSchema,
} from "../schemas";

export const organizationsRouter = createTRPCRouter({
  create: protectedProcedure.input(createOrganizationSchema).mutation(async ({ input, ctx }) => {
    return service.createOrganization(ctx.user, ctx.session.sessionToken, input);
  }),

  update: permissionProcedure("organization:update")
    .input(updateOrganizationSchema)
    .mutation(async ({ input, ctx }) => {
      return service.updateOrganization(ctx.organization.id, ctx.user.id, input);
    }),

  get: orgProcedure.query(({ ctx }) => ({
    ...ctx.organization,
    role: ctx.member.role,
    permissions: [...ctx.permissions],
  })),

  switchActive: protectedProcedure
    .input(switchActiveOrganizationSchema)
    .mutation(async ({ input, ctx }) => {
      await service.switchActiveOrganization(
        ctx.user.id,
        ctx.session.sessionToken,
        input.organizationId,
      );
      return { success: true as const };
    }),

  delete: permissionProcedure("organization:delete").mutation(async ({ ctx }) => {
    await service.deleteOrganization(ctx.organization.id, ctx.user.id);
    return { success: true as const };
  }),
});
