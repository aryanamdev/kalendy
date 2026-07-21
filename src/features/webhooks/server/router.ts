import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createWebhookSchema, webhookIdSchema, toggleWebhookSchema } from "../schemas";

export const webhooksRouter = createTRPCRouter({
  list: permissionProcedure("platform:view").query(({ ctx }) => service.listWebhooks(ctx.db)),

  create: permissionProcedure("platform:manage")
    .input(createWebhookSchema)
    .mutation(({ input, ctx }) =>
      service.createWebhook(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  toggle: permissionProcedure("platform:manage")
    .input(toggleWebhookSchema)
    .mutation(({ input, ctx }) =>
      service.toggleWebhook(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("platform:manage")
    .input(webhookIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteWebhook(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.webhookEndpointId,
      );
      return { success: true as const };
    }),

  listDeliveries: permissionProcedure("platform:view")
    .input(webhookIdSchema)
    .query(({ input, ctx }) => service.listDeliveries(ctx.db, input.webhookEndpointId)),
});
