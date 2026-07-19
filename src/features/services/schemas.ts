import { z } from "zod";

export const createServiceSchema = z.object({
  categoryId: z.uuid().optional(),
  name: z.string().trim().min(1, "Service name is required.").max(150),
  description: z.string().trim().max(2000).optional(),
  durationMinutes: z.number().int().min(1).max(1440),
  price: z.number().min(0),
  currency: z.string().length(3).toUpperCase().default("USD"),
  bufferBeforeMinutes: z.number().int().min(0).max(240).default(0),
  bufferAfterMinutes: z.number().int().min(0).max(240).default(0),
  requiresRoom: z.boolean().default(false),
  taxRateId: z.uuid().optional(),
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = z.object({
  serviceId: z.uuid(),
  categoryId: z.uuid().nullable().optional(),
  name: z.string().trim().min(1).max(150).optional(),
  description: z.string().trim().max(2000).optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
  price: z.number().min(0).optional(),
  currency: z.string().length(3).toUpperCase().optional(),
  bufferBeforeMinutes: z.number().int().min(0).max(240).optional(),
  bufferAfterMinutes: z.number().int().min(0).max(240).optional(),
  requiresRoom: z.boolean().optional(),
  taxRateId: z.uuid().nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const serviceIdSchema = z.object({ serviceId: z.uuid() });

export const addPriceOptionSchema = z.object({
  serviceId: z.uuid(),
  label: z.string().trim().min(1, "Label is required.").max(50),
  durationMinutes: z.number().int().min(1).max(1440),
  price: z.number().min(0),
});
export type AddPriceOptionInput = z.infer<typeof addPriceOptionSchema>;

export const priceOptionIdSchema = z.object({ priceOptionId: z.uuid() });

export const setSkillRequirementsSchema = z.object({
  serviceId: z.uuid(),
  skillIds: z.array(z.uuid()),
});
export type SetSkillRequirementsInput = z.infer<typeof setSkillRequirementsSchema>;

export const setEquipmentRequirementsSchema = z.object({
  serviceId: z.uuid(),
  equipment: z.array(
    z.object({ equipmentId: z.uuid(), quantity: z.number().int().min(1).default(1) }),
  ),
});
export type SetEquipmentRequirementsInput = z.infer<typeof setEquipmentRequirementsSchema>;
