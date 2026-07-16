import { z } from "zod";

export const listPayRatesSchema = z.object({ staffId: z.uuid() });

export const setPayRateSchema = z.object({
  staffId: z.uuid(),
  type: z.enum(["HOURLY", "SALARY"]),
  amount: z.number().min(0),
  currency: z.string().length(3).toUpperCase().default("USD"),
  effectiveFrom: z.iso.date(),
});
export type SetPayRateInput = z.infer<typeof setPayRateSchema>;

export const listCommissionRulesSchema = z.object({ staffId: z.uuid() });

export const createCommissionRuleSchema = z.object({
  staffId: z.uuid(),
  name: z.string().trim().min(1, "Rule name is required.").max(100),
  ratePercent: z.number().min(0).max(100),
  isDefault: z.boolean().default(false),
});
export type CreateCommissionRuleInput = z.infer<typeof createCommissionRuleSchema>;

export const updateCommissionRuleSchema = z.object({
  commissionRuleId: z.uuid(),
  name: z.string().trim().min(1).max(100).optional(),
  ratePercent: z.number().min(0).max(100).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateCommissionRuleInput = z.infer<typeof updateCommissionRuleSchema>;

export const commissionRuleIdSchema = z.object({ commissionRuleId: z.uuid() });
