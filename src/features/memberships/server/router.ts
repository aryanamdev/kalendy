import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  createMembershipPlanSchema,
  updateMembershipPlanSchema,
  membershipPlanIdSchema,
} from "../schemas";

export const membershipsRouter = createTRPCRouter({
  list: permissionProcedure("memberships:view").query(({ ctx }) =>
    service.listMembershipPlans(ctx.db),
  ),

  create: permissionProcedure("memberships:manage")
    .input(createMembershipPlanSchema)
    .mutation(({ input, ctx }) =>
      service.createMembershipPlan(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("memberships:manage")
    .input(updateMembershipPlanSchema)
    .mutation(({ input, ctx }) =>
      service.updateMembershipPlan(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("memberships:manage")
    .input(membershipPlanIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteMembershipPlan(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.membershipPlanId,
      );
      return { success: true as const };
    }),
});
