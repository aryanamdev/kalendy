import { z } from "zod";

export const createVendorSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(150),
  contactName: z.string().trim().max(150).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional(),
  notes: z.string().trim().max(2000).optional(),
});
export type CreateVendorInput = z.infer<typeof createVendorSchema>;

export const updateVendorSchema = z.object({
  vendorId: z.uuid(),
  name: z.string().trim().min(1).max(150).optional(),
  contactName: z.string().trim().max(150).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional(),
  notes: z.string().trim().max(2000).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});
export type UpdateVendorInput = z.infer<typeof updateVendorSchema>;

export const vendorIdSchema = z.object({ vendorId: z.uuid() });
