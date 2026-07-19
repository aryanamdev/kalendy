import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createCampaignSchema, campaignIdSchema, audienceFilterSchema } from "../schemas";

export const campaignsRouter = createTRPCRouter({
  list: permissionProcedure("campaigns:view").query(({ ctx }) => service.listCampaigns(ctx.db)),

  get: permissionProcedure("campaigns:view")
    .input(campaignIdSchema)
    .query(({ input, ctx }) => service.getCampaign(ctx.db, input.campaignId)),

  previewAudience: permissionProcedure("campaigns:manage")
    .input(audienceFilterSchema)
    .query(({ input, ctx }) => service.previewAudience(ctx.db, input)),

  create: permissionProcedure("campaigns:manage")
    .input(createCampaignSchema)
    .mutation(({ input, ctx }) =>
      service.createCampaign(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("campaigns:manage")
    .input(campaignIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteCampaign(ctx.db, ctx.organization.id, ctx.user.id, input.campaignId);
      return { success: true as const };
    }),

  send: permissionProcedure("campaigns:manage")
    .input(campaignIdSchema)
    .mutation(({ input, ctx }) =>
      service.sendCampaign(ctx.db, ctx.organization.id, ctx.user.id, input.campaignId),
    ),
});
