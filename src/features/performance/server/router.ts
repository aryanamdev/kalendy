import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  listTargetsSchema,
  setTargetSchema,
  targetIdSchema,
  listReviewsSchema,
  addReviewSchema,
} from "../schemas";

export const performanceRouter = createTRPCRouter({
  listTargets: permissionProcedure("performance:view")
    .input(listTargetsSchema)
    .query(({ input, ctx }) => service.listTargets(ctx.db, input.staffId)),

  setTarget: permissionProcedure("performance:manage")
    .input(setTargetSchema)
    .mutation(({ input, ctx }) =>
      service.setTarget(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  deleteTarget: permissionProcedure("performance:manage")
    .input(targetIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteTarget(ctx.db, ctx.organization.id, ctx.user.id, input.targetId);
      return { success: true as const };
    }),

  listReviews: permissionProcedure("performance:view")
    .input(listReviewsSchema)
    .query(({ input, ctx }) => service.listReviews(ctx.db, input.staffId)),

  addReview: permissionProcedure("performance:manage")
    .input(addReviewSchema)
    .mutation(({ input, ctx }) =>
      service.addReview(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
});
