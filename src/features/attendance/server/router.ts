import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import * as staffService from "@/features/staff/server/service";
import { listAttendanceSchema, setAttendanceStatusSchema } from "../schemas";

export const attendanceRouter = createTRPCRouter({
  list: permissionProcedure("attendance:view")
    .input(listAttendanceSchema)
    .query(({ input, ctx }) => service.listAttendance(ctx.db, input)),

  clockIn: permissionProcedure("attendance:clock_self").mutation(async ({ ctx }) => {
    const own = await staffService.getOwnStaffProfile(ctx.db, ctx.member.id);
    return service.clockIn(ctx.db, ctx.organization.id, ctx.user.id, own.id);
  }),

  clockOut: permissionProcedure("attendance:clock_self").mutation(async ({ ctx }) => {
    const own = await staffService.getOwnStaffProfile(ctx.db, ctx.member.id);
    return service.clockOut(ctx.db, ctx.organization.id, ctx.user.id, own.id);
  }),

  setStatus: permissionProcedure("attendance:manage")
    .input(setAttendanceStatusSchema)
    .mutation(({ input, ctx }) =>
      service.setAttendanceStatus(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
});
