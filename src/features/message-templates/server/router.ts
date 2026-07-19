import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createTemplateSchema, templateIdSchema } from "../schemas";

export const messageTemplatesRouter = createTRPCRouter({
  list: permissionProcedure("inbox:view").query(({ ctx }) => service.listTemplates(ctx.db)),

  create: permissionProcedure("inbox:manage")
    .input(createTemplateSchema)
    .mutation(({ input, ctx }) =>
      service.createTemplate(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("inbox:manage")
    .input(templateIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteTemplate(ctx.db, ctx.organization.id, ctx.user.id, input.templateId);
      return { success: true as const };
    }),
});
