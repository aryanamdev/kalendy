import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { checkoutSchema, listOrdersSchema, orderIdSchema, refundPaymentSchema } from "../schemas";

export const ordersRouter = createTRPCRouter({
  checkout: permissionProcedure("orders:checkout")
    .input(checkoutSchema)
    .mutation(({ input, ctx }) =>
      service.checkout(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  list: permissionProcedure("orders:view")
    .input(listOrdersSchema)
    .query(({ input, ctx }) => service.listOrders(ctx.db, input)),

  get: permissionProcedure("orders:view")
    .input(orderIdSchema)
    .query(({ input, ctx }) => service.getOrder(ctx.db, input.orderId)),

  refundPayment: permissionProcedure("orders:refund")
    .input(refundPaymentSchema)
    .mutation(({ input, ctx }) =>
      service.refundPayment(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
});
