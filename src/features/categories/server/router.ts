import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createCategorySchema, updateCategorySchema, categoryIdSchema } from "../schemas";

export const categoriesRouter = createTRPCRouter({
  list: permissionProcedure("categories:view").query(({ ctx }) => service.listCategories(ctx.db)),

  create: permissionProcedure("categories:manage")
    .input(createCategorySchema)
    .mutation(({ input, ctx }) =>
      service.createCategory(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("categories:manage")
    .input(updateCategorySchema)
    .mutation(({ input, ctx }) =>
      service.updateCategory(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("categories:manage")
    .input(categoryIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteCategory(ctx.db, ctx.organization.id, ctx.user.id, input.categoryId);
      return { success: true as const };
    }),
});
