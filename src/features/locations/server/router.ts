import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  createLocationSchema,
  updateLocationSchema,
  locationIdSchema,
  updateWorkingHoursSchema,
  addHolidaySchema,
  removeHolidaySchema,
} from "../schemas";

export const locationsRouter = createTRPCRouter({
  list: permissionProcedure("locations:view").query(({ ctx }) => service.listLocations(ctx.db)),

  get: permissionProcedure("locations:view")
    .input(locationIdSchema)
    .query(({ input, ctx }) => service.getLocation(ctx.db, input.locationId)),

  create: permissionProcedure("locations:create")
    .input(createLocationSchema)
    .mutation(({ input, ctx }) =>
      service.createLocation(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        ctx.organization.timezone,
        input,
      ),
    ),

  update: permissionProcedure("locations:update")
    .input(updateLocationSchema)
    .mutation(({ input, ctx }) =>
      service.updateLocation(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("locations:delete")
    .input(locationIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteLocation(ctx.db, ctx.organization.id, ctx.user.id, input.locationId);
      return { success: true as const };
    }),

  setPrimary: permissionProcedure("locations:update")
    .input(locationIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.setPrimaryLocation(ctx.db, ctx.organization.id, ctx.user.id, input.locationId);
      return { success: true as const };
    }),

  updateWorkingHours: permissionProcedure("locations:update")
    .input(updateWorkingHoursSchema)
    .mutation(({ input, ctx }) =>
      service.updateWorkingHours(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  addHoliday: permissionProcedure("locations:update")
    .input(addHolidaySchema)
    .mutation(({ input, ctx }) =>
      service.addHoliday(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  removeHoliday: permissionProcedure("locations:update")
    .input(removeHolidaySchema)
    .mutation(async ({ input, ctx }) => {
      await service.removeHoliday(ctx.db, ctx.organization.id, ctx.user.id, input.holidayId);
      return { success: true as const };
    }),
});
