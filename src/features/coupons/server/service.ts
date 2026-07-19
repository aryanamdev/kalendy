import { TRPCError } from "@trpc/server";
import { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateCouponInput, UpdateCouponInput } from "../schemas";

export async function listCoupons(scopedDb: TenantScopedClient) {
  return scopedDb.coupon.findMany({ orderBy: { createdAt: "desc" } });
}

export async function createCoupon(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateCouponInput,
) {
  const code = input.code.toUpperCase();
  try {
    return await scopedDb.$transaction(async (tx) => {
      const coupon = await tx.coupon.create({
        data: {
          organizationId,
          code,
          type: input.type,
          valueBps: input.type === "PERCENT" ? Math.round(input.value * 100) : null,
          amountMinor: input.type === "FIXED" ? Math.round(input.value * 100) : null,
          maxRedemptions: input.maxRedemptions,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        },
      });
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "coupon.created",
        entityType: "Coupon",
        entityId: coupon.id,
        after: { code: coupon.code, type: coupon.type },
      });
      return coupon;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new TRPCError({ code: "CONFLICT", message: "A coupon with this code already exists." });
    }
    throw error;
  }
}

export async function updateCoupon(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateCouponInput,
) {
  const before = await scopedDb.coupon.findFirst({ where: { id: input.couponId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Coupon not found." });

  return scopedDb.$transaction(async (tx) => {
    const coupon = await tx.coupon.update({
      where: { id: input.couponId },
      data: { isActive: input.isActive },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "coupon.updated",
      entityType: "Coupon",
      entityId: coupon.id,
      before: { isActive: before.isActive },
      after: { isActive: coupon.isActive },
    });
    return coupon;
  });
}

export async function deleteCoupon(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  couponId: string,
) {
  const coupon = await scopedDb.coupon.findFirst({ where: { id: couponId } });
  if (!coupon) throw new TRPCError({ code: "NOT_FOUND", message: "Coupon not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.coupon.delete({ where: { id: couponId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "coupon.deleted",
      entityType: "Coupon",
      entityId: couponId,
      before: { code: coupon.code },
    });
  });
}
