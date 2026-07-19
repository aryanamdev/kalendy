import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  createPurchaseOrderSchema,
  purchaseOrderIdSchema,
  listPurchaseOrdersSchema,
  receivePurchaseOrderSchema,
} from "../schemas";

export const purchaseOrdersRouter = createTRPCRouter({
  list: permissionProcedure("purchase_orders:view")
    .input(listPurchaseOrdersSchema)
    .query(({ input, ctx }) => service.listPurchaseOrders(ctx.db, input.locationId)),

  get: permissionProcedure("purchase_orders:view")
    .input(purchaseOrderIdSchema)
    .query(({ input, ctx }) => service.getPurchaseOrder(ctx.db, input.purchaseOrderId)),

  create: permissionProcedure("purchase_orders:manage")
    .input(createPurchaseOrderSchema)
    .mutation(({ input, ctx }) =>
      service.createPurchaseOrder(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  markOrdered: permissionProcedure("purchase_orders:manage")
    .input(purchaseOrderIdSchema)
    .mutation(({ input, ctx }) =>
      service.markOrdered(ctx.db, ctx.organization.id, ctx.user.id, input.purchaseOrderId),
    ),

  cancel: permissionProcedure("purchase_orders:manage")
    .input(purchaseOrderIdSchema)
    .mutation(({ input, ctx }) =>
      service.cancelPurchaseOrder(ctx.db, ctx.organization.id, ctx.user.id, input.purchaseOrderId),
    ),

  receive: permissionProcedure("purchase_orders:manage")
    .input(receivePurchaseOrderSchema)
    .mutation(({ input, ctx }) =>
      service.receivePurchaseOrder(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
});
