import { createTRPCRouter, orgProcedure } from "@/server/api/trpc";
import { getEffectiveFeatures } from "@/server/features";

export const featuresRouter = createTRPCRouter({
  getEffective: orgProcedure.query(({ ctx }) => getEffectiveFeatures(ctx.organization.id)),
});
