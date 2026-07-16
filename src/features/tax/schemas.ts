import { z } from "zod";

export const createTaxRateSchema = z.object({
  name: z.string().trim().min(1, "Tax rate name is required.").max(100),
  // Percentage as the user types it (e.g. 8.25); converted to basis points server-side.
  ratePercent: z.number().min(0).max(100),
  isDefault: z.boolean().default(false),
});
export type CreateTaxRateInput = z.infer<typeof createTaxRateSchema>;

export const updateTaxRateSchema = z.object({
  taxRateId: z.uuid(),
  name: z.string().trim().min(1).max(100).optional(),
  ratePercent: z.number().min(0).max(100).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateTaxRateInput = z.infer<typeof updateTaxRateSchema>;

export const taxRateIdSchema = z.object({ taxRateId: z.uuid() });
