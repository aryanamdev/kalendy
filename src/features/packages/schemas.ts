import { z } from "zod";

const packageItemSchema = z.object({
  serviceId: z.uuid(),
  quantity: z.number().int().min(1).default(1),
});

export const createPackageSchema = z.object({
  name: z.string().trim().min(1, "Package name is required.").max(150),
  description: z.string().trim().max(1000).optional(),
  price: z.number().min(0),
  validityDays: z.number().int().min(1).optional(),
  items: z.array(packageItemSchema).min(1, "Add at least one service."),
});
export type CreatePackageInput = z.infer<typeof createPackageSchema>;

export const updatePackageSchema = z.object({
  packageId: z.uuid(),
  name: z.string().trim().min(1).max(150).optional(),
  description: z.string().trim().max(1000).optional(),
  price: z.number().min(0).optional(),
  validityDays: z.number().int().min(1).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  items: z.array(packageItemSchema).min(1).optional(),
});
export type UpdatePackageInput = z.infer<typeof updatePackageSchema>;

export const packageIdSchema = z.object({ packageId: z.uuid() });
