import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  businessInsightsSchema,
  customerSummarySchema,
  suggestCampaignMessageSchema,
  suggestReplySchema,
} from "../schemas";

export const aiRouter = createTRPCRouter({
  generateBusinessInsights: permissionProcedure("analytics:view")
    .input(businessInsightsSchema)
    .mutation(({ input, ctx }) => service.generateBusinessInsights(ctx.db, input)),

  generateCustomerSummary: permissionProcedure("customer_records:manage")
    .input(customerSummarySchema)
    .mutation(({ input, ctx }) =>
      service.generateCustomerSummary(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  suggestCampaignMessage: permissionProcedure("campaigns:manage")
    .input(suggestCampaignMessageSchema)
    .mutation(({ input }) => service.suggestCampaignMessage(input)),

  suggestReply: permissionProcedure("inbox:manage")
    .input(suggestReplySchema)
    .mutation(({ input, ctx }) => service.suggestReply(ctx.db, input)),
});
