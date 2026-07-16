import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createTaxRateSchema, updateTaxRateSchema, taxRateIdSchema } from "../schemas";

export const taxRouter = createTRPCRouter({
  list: permissionProcedure("tax:view").query(({ ctx }) => service.listTaxRates(ctx.db)),

  create: permissionProcedure("tax:manage")
    .input(createTaxRateSchema)
    .mutation(({ input, ctx }) =>
      service.createTaxRate(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("tax:manage")
    .input(updateTaxRateSchema)
    .mutation(({ input, ctx }) =>
      service.updateTaxRate(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("tax:manage")
    .input(taxRateIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteTaxRate(ctx.db, ctx.organization.id, ctx.user.id, input.taxRateId);
      return { success: true as const };
    }),
});
