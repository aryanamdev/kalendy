import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createRoleSchema, updateRoleSchema, deleteRoleSchema } from "../schemas";

export const rolesRouter = createTRPCRouter({
  list: permissionProcedure("roles:view").query(({ ctx }) => service.listRoles(ctx.db)),

  create: permissionProcedure("roles:create")
    .input(createRoleSchema)
    .mutation(async ({ input, ctx }) => {
      return service.createRole(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        ctx.member.role.isOwnerRole,
        input,
      );
    }),

  update: permissionProcedure("roles:update")
    .input(updateRoleSchema)
    .mutation(async ({ input, ctx }) => {
      await service.updateRole(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        ctx.member.role.isOwnerRole,
        input,
      );
      return { success: true as const };
    }),

  delete: permissionProcedure("roles:delete")
    .input(deleteRoleSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteRole(ctx.db, ctx.organization.id, ctx.user.id, input.roleId);
      return { success: true as const };
    }),
});
