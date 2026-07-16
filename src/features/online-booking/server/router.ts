import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { getOnlineBookingSchema, updateOnlineBookingSchema } from "../schemas";

export const onlineBookingRouter = createTRPCRouter({
  get: permissionProcedure("online_booking:view")
    .input(getOnlineBookingSchema)
    .query(({ input, ctx }) => service.getOnlineBookingSettings(ctx.db, input.locationId)),

  update: permissionProcedure("online_booking:manage")
    .input(updateOnlineBookingSchema)
    .mutation(({ input, ctx }) =>
      service.updateOnlineBookingSettings(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
});
