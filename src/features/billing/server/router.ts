import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createCheckoutSessionSchema } from "../schemas";

export const billingRouter = createTRPCRouter({
  getSubscription: permissionProcedure("billing:view").query(({ ctx }) =>
    service.getSubscription(ctx.db),
  ),

  listPlans: permissionProcedure("billing:view").query(() => service.listPlans()),

  listInvoices: permissionProcedure("billing:view").query(({ ctx }) =>
    service.listInvoices(ctx.db),
  ),

  createCheckoutSession: permissionProcedure("billing:manage")
    .input(createCheckoutSessionSchema)
    .mutation(async ({ input, ctx }) => {
      return service.createCheckoutSession(ctx.db, ctx.organization, ctx.user.email, input);
    }),

  createPortalSession: permissionProcedure("billing:manage").mutation(({ ctx }) =>
    service.createPortalSession(ctx.db),
  ),
});
