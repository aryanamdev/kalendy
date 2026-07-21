import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createApiKeySchema, apiKeyIdSchema } from "../schemas";

export const apiKeysRouter = createTRPCRouter({
  list: permissionProcedure("platform:view").query(({ ctx }) => service.listApiKeys(ctx.db)),

  create: permissionProcedure("platform:manage")
    .input(createApiKeySchema)
    .mutation(({ input, ctx }) =>
      service.createApiKey(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  revoke: permissionProcedure("platform:manage")
    .input(apiKeyIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.revokeApiKey(ctx.db, ctx.organization.id, ctx.user.id, input.apiKeyId);
      return { success: true as const };
    }),
});
