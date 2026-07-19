import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createPackageSchema, updatePackageSchema, packageIdSchema } from "../schemas";

export const packagesRouter = createTRPCRouter({
  list: permissionProcedure("packages:view").query(({ ctx }) => service.listPackages(ctx.db)),

  create: permissionProcedure("packages:manage")
    .input(createPackageSchema)
    .mutation(({ input, ctx }) =>
      service.createPackage(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("packages:manage")
    .input(updatePackageSchema)
    .mutation(({ input, ctx }) =>
      service.updatePackage(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("packages:manage")
    .input(packageIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deletePackage(ctx.db, ctx.organization.id, ctx.user.id, input.packageId);
      return { success: true as const };
    }),
});
