import { z } from "zod";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { dateRangeSchema } from "../schemas";

const locationOnlySchema = z.object({ locationId: z.uuid() });

export const analyticsRouter = createTRPCRouter({
  revenueByDay: permissionProcedure("analytics:view")
    .input(dateRangeSchema)
    .query(({ input, ctx }) => service.revenueByDay(ctx.db, input)),

  topServices: permissionProcedure("analytics:view")
    .input(dateRangeSchema)
    .query(({ input, ctx }) => service.topServices(ctx.db, input)),

  topStaff: permissionProcedure("analytics:view")
    .input(dateRangeSchema)
    .query(({ input, ctx }) => service.topStaff(ctx.db, input)),

  paymentMethodMix: permissionProcedure("analytics:view")
    .input(dateRangeSchema)
    .query(({ input, ctx }) => service.paymentMethodMix(ctx.db, input)),

  customerGrowth: permissionProcedure("analytics:view")
    .input(dateRangeSchema)
    .query(({ input, ctx }) => service.customerGrowth(ctx.db, input)),

  inventorySnapshot: permissionProcedure("analytics:view")
    .input(locationOnlySchema)
    .query(({ input, ctx }) => service.inventorySnapshot(ctx.db, input.locationId)),

  grossProfit: permissionProcedure("analytics:view")
    .input(dateRangeSchema)
    .query(({ input, ctx }) => service.grossProfit(ctx.db, input)),

  revenueForecast: permissionProcedure("analytics:view")
    .input(locationOnlySchema)
    .query(({ input, ctx }) => service.revenueForecast(ctx.db, input.locationId)),
});
