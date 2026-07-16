import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  getStaffWorkingHoursSchema,
  updateStaffWorkingHoursSchema,
  listShiftsSchema,
  createShiftSchema,
  updateShiftSchema,
  shiftIdSchema,
} from "../schemas";

export const schedulingRouter = createTRPCRouter({
  getWorkingHours: permissionProcedure("scheduling:view")
    .input(getStaffWorkingHoursSchema)
    .query(({ input, ctx }) =>
      service.getStaffWorkingHours(ctx.db, input.staffId, input.locationId),
    ),

  updateWorkingHours: permissionProcedure("scheduling:manage")
    .input(updateStaffWorkingHoursSchema)
    .mutation(({ input, ctx }) =>
      service.updateStaffWorkingHours(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  listShifts: permissionProcedure("scheduling:view")
    .input(listShiftsSchema)
    .query(({ input, ctx }) => service.listShifts(ctx.db, input)),

  createShift: permissionProcedure("scheduling:manage")
    .input(createShiftSchema)
    .mutation(({ input, ctx }) =>
      service.createShift(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  updateShift: permissionProcedure("scheduling:manage")
    .input(updateShiftSchema)
    .mutation(({ input, ctx }) =>
      service.updateShift(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  deleteShift: permissionProcedure("scheduling:manage")
    .input(shiftIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteShift(ctx.db, ctx.organization.id, ctx.user.id, input.shiftId);
      return { success: true as const };
    }),
});
