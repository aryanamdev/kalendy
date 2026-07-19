import { TRPCError } from "@trpc/server";
import { createTRPCRouter, orgProcedure, permissionProcedure } from "@/server/api/trpc";
import { can } from "@/lib/permissions";
import * as service from "./service";
import {
  getAvailabilitySchema,
  listAppointmentsSchema,
  appointmentIdSchema,
  createAppointmentSchema,
  rescheduleAppointmentSchema,
  cancelAppointmentSchema,
  cancelSeriesSchema,
  listRangeSchema,
  moveServiceSchema,
  resizeServiceSchema,
  bulkCancelSchema,
  dateRangeSchema,
} from "../schemas";

export const appointmentsRouter = createTRPCRouter({
  getAvailability: permissionProcedure("appointments:view")
    .input(getAvailabilitySchema)
    .query(({ input, ctx }) => service.getAvailability(ctx.db, input)),

  list: permissionProcedure("appointments:view")
    .input(listAppointmentsSchema)
    .query(({ input, ctx }) => service.listAppointments(ctx.db, input.locationId, input.date)),

  get: permissionProcedure("appointments:view")
    .input(appointmentIdSchema)
    .query(({ input, ctx }) => service.getAppointment(ctx.db, input.appointmentId)),

  create: permissionProcedure("appointments:create")
    .input(createAppointmentSchema)
    .mutation(({ input, ctx }) =>
      service.createAppointment(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  reschedule: permissionProcedure("appointments:update")
    .input(rescheduleAppointmentSchema)
    .mutation(({ input, ctx }) =>
      service.rescheduleAppointment(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  checkIn: permissionProcedure("appointments:update")
    .input(appointmentIdSchema)
    .mutation(({ input, ctx }) =>
      service.checkIn(ctx.db, ctx.organization.id, ctx.user.id, input.appointmentId),
    ),

  checkOut: permissionProcedure("appointments:update")
    .input(appointmentIdSchema)
    .mutation(({ input, ctx }) =>
      service.checkOut(ctx.db, ctx.organization.id, ctx.user.id, input.appointmentId),
    ),

  cancel: orgProcedure.input(cancelAppointmentSchema).mutation(async ({ input, ctx }) => {
    const scope = can(ctx.permissions, "appointments:cancel:any")
      ? "any"
      : can(ctx.permissions, "appointments:cancel:own")
        ? "own"
        : null;
    if (!scope) throw new TRPCError({ code: "FORBIDDEN", message: "Missing required permission." });

    const staffProfile =
      scope === "own"
        ? await ctx.db.staffProfile.findFirst({ where: { memberId: ctx.member.id } })
        : null;

    await service.cancelAppointment(
      ctx.db,
      ctx.organization.id,
      ctx.user.id,
      staffProfile?.id ?? null,
      scope,
      input,
    );
    return { success: true as const };
  }),

  cancelSeries: permissionProcedure("appointments:cancel:any")
    .input(cancelSeriesSchema)
    .mutation(({ input, ctx }) =>
      service.cancelSeries(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  listRange: permissionProcedure("appointments:view")
    .input(listRangeSchema)
    .query(({ input, ctx }) => service.listRange(ctx.db, input)),

  moveService: permissionProcedure("appointments:update")
    .input(moveServiceSchema)
    .mutation(({ input, ctx }) =>
      service.moveService(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  resizeService: permissionProcedure("appointments:update")
    .input(resizeServiceSchema)
    .mutation(({ input, ctx }) =>
      service.resizeService(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  bulkCancel: permissionProcedure("appointments:cancel:any")
    .input(bulkCancelSchema)
    .mutation(({ input, ctx }) =>
      service.bulkCancel(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  occupancy: permissionProcedure("appointments:view")
    .input(dateRangeSchema)
    .query(({ input, ctx }) => service.occupancy(ctx.db, input)),

  revenueSummary: permissionProcedure("appointments:view")
    .input(dateRangeSchema)
    .query(({ input, ctx }) => service.revenueSummary(ctx.db, input)),
});
