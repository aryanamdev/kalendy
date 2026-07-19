import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createVendorSchema, updateVendorSchema, vendorIdSchema } from "../schemas";

export const vendorsRouter = createTRPCRouter({
  list: permissionProcedure("inventory:view").query(({ ctx }) => service.listVendors(ctx.db)),

  create: permissionProcedure("inventory:manage")
    .input(createVendorSchema)
    .mutation(({ input, ctx }) =>
      service.createVendor(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("inventory:manage")
    .input(updateVendorSchema)
    .mutation(({ input, ctx }) =>
      service.updateVendor(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("inventory:manage")
    .input(vendorIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteVendor(ctx.db, ctx.organization.id, ctx.user.id, input.vendorId);
      return { success: true as const };
    }),
});
