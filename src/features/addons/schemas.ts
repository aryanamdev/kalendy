import { z } from "zod";

export const createAddOnSchema = z.object({
  name: z.string().trim().min(1, "Add-on name is required.").max(150),
  description: z.string().trim().max(1000).optional(),
  price: z.number().min(0),
  durationMinutes: z.number().int().min(0).max(480).default(0),
});
export type CreateAddOnInput = z.infer<typeof createAddOnSchema>;

export const updateAddOnSchema = z.object({
  addOnId: z.uuid(),
  name: z.string().trim().min(1).max(150).optional(),
  description: z.string().trim().max(1000).optional(),
  price: z.number().min(0).optional(),
  durationMinutes: z.number().int().min(0).max(480).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});
export type UpdateAddOnInput = z.infer<typeof updateAddOnSchema>;

export const addOnIdSchema = z.object({ addOnId: z.uuid() });

export const linkAddOnSchema = z.object({ serviceId: z.uuid(), addOnId: z.uuid() });
