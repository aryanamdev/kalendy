import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createCouponSchema, updateCouponSchema, couponIdSchema } from "../schemas";

export const couponsRouter = createTRPCRouter({
  list: permissionProcedure("coupons:view").query(({ ctx }) => service.listCoupons(ctx.db)),

  create: permissionProcedure("coupons:manage")
    .input(createCouponSchema)
    .mutation(({ input, ctx }) =>
      service.createCoupon(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("coupons:manage")
    .input(updateCouponSchema)
    .mutation(({ input, ctx }) =>
      service.updateCoupon(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("coupons:manage")
    .input(couponIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteCoupon(ctx.db, ctx.organization.id, ctx.user.id, input.couponId);
      return { success: true as const };
    }),
});
