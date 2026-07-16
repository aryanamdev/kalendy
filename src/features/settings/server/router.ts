import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { updateSettingsSchema } from "../schemas";

export const settingsRouter = createTRPCRouter({
  get: permissionProcedure("settings:view").query(({ ctx }) => service.getSettings(ctx.db)),

  update: permissionProcedure("settings:update")
    .input(updateSettingsSchema)
    .mutation(async ({ input, ctx }) => {
      await service.updateSettings(ctx.db, ctx.organization.id, ctx.user.id, input);
      return { success: true as const };
    }),
});
