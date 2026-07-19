import { z } from "zod";

export const createCouponSchema = z.object({
  code: z.string().trim().min(1, "Code is required.").max(40),
  type: z.enum(["PERCENT", "FIXED"]),
  // Percent as the user types it (e.g. 15) or a dollar amount, depending on type.
  value: z.number().min(0),
  maxRedemptions: z.number().int().min(1).optional(),
  expiresAt: z.string().optional(),
});
export type CreateCouponInput = z.infer<typeof createCouponSchema>;

export const updateCouponSchema = z.object({
  couponId: z.uuid(),
  isActive: z.boolean().optional(),
});
export type UpdateCouponInput = z.infer<typeof updateCouponSchema>;

export const couponIdSchema = z.object({ couponId: z.uuid() });
