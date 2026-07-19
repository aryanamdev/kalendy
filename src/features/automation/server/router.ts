import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createWorkflowSchema, workflowIdSchema, toggleWorkflowSchema } from "../schemas";

export const workflowsRouter = createTRPCRouter({
  list: permissionProcedure("automation:view").query(({ ctx }) => service.listWorkflows(ctx.db)),

  get: permissionProcedure("automation:view")
    .input(workflowIdSchema)
    .query(({ input, ctx }) => service.getWorkflow(ctx.db, input.workflowId)),

  create: permissionProcedure("automation:manage")
    .input(createWorkflowSchema)
    .mutation(({ input, ctx }) =>
      service.createWorkflow(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("automation:manage")
    .input(workflowIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteWorkflow(ctx.db, ctx.organization.id, ctx.user.id, input.workflowId);
      return { success: true as const };
    }),

  toggle: permissionProcedure("automation:manage")
    .input(toggleWorkflowSchema)
    .mutation(({ input, ctx }) =>
      service.toggleWorkflow(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.workflowId,
        input.isActive,
      ),
    ),

  listRuns: permissionProcedure("automation:view")
    .input(workflowIdSchema)
    .query(({ input, ctx }) => service.listRuns(ctx.db, input.workflowId)),
});
