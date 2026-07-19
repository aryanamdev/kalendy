import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createAddOnSchema, updateAddOnSchema, addOnIdSchema, linkAddOnSchema } from "../schemas";

export const addonsRouter = createTRPCRouter({
  list: permissionProcedure("addons:view").query(({ ctx }) => service.listAddOns(ctx.db)),

  create: permissionProcedure("addons:manage")
    .input(createAddOnSchema)
    .mutation(({ input, ctx }) =>
      service.createAddOn(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("addons:manage")
    .input(updateAddOnSchema)
    .mutation(({ input, ctx }) =>
      service.updateAddOn(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("addons:manage")
    .input(addOnIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteAddOn(ctx.db, ctx.organization.id, ctx.user.id, input.addOnId);
      return { success: true as const };
    }),

  linkToService: permissionProcedure("addons:manage")
    .input(linkAddOnSchema)
    .mutation(async ({ input, ctx }) => {
      await service.linkToService(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.serviceId,
        input.addOnId,
      );
      return { success: true as const };
    }),

  unlinkFromService: permissionProcedure("addons:manage")
    .input(linkAddOnSchema)
    .mutation(async ({ input, ctx }) => {
      await service.unlinkFromService(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.serviceId,
        input.addOnId,
      );
      return { success: true as const };
    }),
});
