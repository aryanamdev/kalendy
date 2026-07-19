import { z } from "zod";

const benefitSchema = z.object({
  serviceId: z.uuid(),
  creditsPerPeriod: z.number().int().min(1).default(1),
});

export const createMembershipPlanSchema = z.object({
  name: z.string().trim().min(1, "Plan name is required.").max(150),
  description: z.string().trim().max(1000).optional(),
  price: z.number().min(0),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]),
  discountPercent: z.number().min(0).max(100).default(0),
  benefits: z.array(benefitSchema).default([]),
});
export type CreateMembershipPlanInput = z.infer<typeof createMembershipPlanSchema>;

export const updateMembershipPlanSchema = z.object({
  membershipPlanId: z.uuid(),
  name: z.string().trim().min(1).max(150).optional(),
  description: z.string().trim().max(1000).optional(),
  price: z.number().min(0).optional(),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]).optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  benefits: z.array(benefitSchema).optional(),
});
export type UpdateMembershipPlanInput = z.infer<typeof updateMembershipPlanSchema>;

export const membershipPlanIdSchema = z.object({ membershipPlanId: z.uuid() });
