import { TRPCError } from "@trpc/server";
import { orgProcedure, createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { can } from "@/lib/permissions";
import * as service from "./service";
import * as staffService from "@/features/staff/server/service";
import { requestLeaveSchema, listLeaveSchema, leaveRequestIdSchema } from "../schemas";

export const leaveRouter = createTRPCRouter({
  list: orgProcedure.input(listLeaveSchema).query(async ({ input, ctx }) => {
    if (can(ctx.permissions, "leave:view")) {
      return service.listLeaveRequests(ctx.db, input, null);
    }
    if (can(ctx.permissions, "leave:request")) {
      const own = await staffService.getOwnStaffProfile(ctx.db, ctx.member.id);
      return service.listLeaveRequests(ctx.db, input, own.id);
    }
    throw new TRPCError({ code: "FORBIDDEN", message: "Missing required permission." });
  }),

  request: permissionProcedure("leave:request")
    .input(requestLeaveSchema)
    .mutation(async ({ input, ctx }) => {
      const own = await staffService.getOwnStaffProfile(ctx.db, ctx.member.id);
      return service.requestLeave(ctx.db, ctx.organization.id, ctx.user.id, own.id, input);
    }),

  approve: permissionProcedure("leave:approve")
    .input(leaveRequestIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.approveLeave(ctx.db, ctx.organization.id, ctx.user.id, input.leaveRequestId);
      return { success: true as const };
    }),

  reject: permissionProcedure("leave:approve")
    .input(leaveRequestIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.rejectLeave(ctx.db, ctx.organization.id, ctx.user.id, input.leaveRequestId);
      return { success: true as const };
    }),

  cancel: permissionProcedure("leave:request")
    .input(leaveRequestIdSchema)
    .mutation(async ({ input, ctx }) => {
      const own = await staffService.getOwnStaffProfile(ctx.db, ctx.member.id);
      await service.cancelLeave(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.leaveRequestId,
        own.id,
      );
      return { success: true as const };
    }),
});
