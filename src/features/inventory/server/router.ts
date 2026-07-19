import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  createProductSchema,
  updateProductSchema,
  productIdSchema,
  listStockSchema,
  adjustStockSchema,
  lowStockSchema,
  expiringSoonSchema,
  forecastSchema,
  createTransferSchema,
  listTransfersSchema,
} from "../schemas";

export const productsRouter = createTRPCRouter({
  list: permissionProcedure("inventory:view").query(({ ctx }) => service.listProducts(ctx.db)),

  create: permissionProcedure("inventory:manage")
    .input(createProductSchema)
    .mutation(({ input, ctx }) =>
      service.createProduct(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("inventory:manage")
    .input(updateProductSchema)
    .mutation(({ input, ctx }) =>
      service.updateProduct(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("inventory:manage")
    .input(productIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteProduct(ctx.db, ctx.organization.id, ctx.user.id, input.productId);
      return { success: true as const };
    }),
});

export const productStockRouter = createTRPCRouter({
  list: permissionProcedure("inventory:view")
    .input(listStockSchema)
    .query(({ input, ctx }) => service.listStock(ctx.db, input.locationId)),

  lowStock: permissionProcedure("inventory:view")
    .input(lowStockSchema)
    .query(({ input, ctx }) => service.lowStock(ctx.db, input.locationId)),

  expiringSoon: permissionProcedure("inventory:view")
    .input(expiringSoonSchema)
    .query(({ input, ctx }) => service.expiringSoon(ctx.db, input.locationId, input.withinDays)),

  forecast: permissionProcedure("inventory:view")
    .input(forecastSchema)
    .query(({ input, ctx }) => service.forecast(ctx.db, input.locationId)),

  adjust: permissionProcedure("inventory:manage")
    .input(adjustStockSchema)
    .mutation(({ input, ctx }) =>
      service.adjustStock(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
});

export const stockTransfersRouter = createTRPCRouter({
  list: permissionProcedure("inventory:view")
    .input(listTransfersSchema)
    .query(({ input, ctx }) => service.listTransfers(ctx.db, input.locationId)),

  create: permissionProcedure("inventory:manage")
    .input(createTransferSchema)
    .mutation(({ input, ctx }) =>
      service.createTransfer(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
});
