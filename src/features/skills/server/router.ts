import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createSkillSchema, updateSkillSchema, skillIdSchema } from "../schemas";

export const skillsRouter = createTRPCRouter({
  list: permissionProcedure("skills:view").query(({ ctx }) => service.listSkills(ctx.db)),

  create: permissionProcedure("skills:manage")
    .input(createSkillSchema)
    .mutation(({ input, ctx }) =>
      service.createSkill(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("skills:manage")
    .input(updateSkillSchema)
    .mutation(({ input, ctx }) =>
      service.updateSkill(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("skills:manage")
    .input(skillIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteSkill(ctx.db, ctx.organization.id, ctx.user.id, input.skillId);
      return { success: true as const };
    }),
});
