import { z } from "zod";

const consumptionSchema = z.object({
  serviceId: z.uuid(),
  quantityPerService: z.number().int().min(1).default(1),
});

export const createProductSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(150),
  sku: z.string().trim().min(1, "SKU is required.").max(60),
  barcode: z.string().trim().max(60).optional(),
  cost: z.number().min(0),
  price: z.number().min(0).optional(),
  reorderThreshold: z.number().int().min(0).default(0),
  consumption: z.array(consumptionSchema).default([]),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = z.object({
  productId: z.uuid(),
  name: z.string().trim().min(1).max(150).optional(),
  sku: z.string().trim().min(1).max(60).optional(),
  barcode: z.string().trim().max(60).optional(),
  cost: z.number().min(0).optional(),
  price: z.number().min(0).optional(),
  reorderThreshold: z.number().int().min(0).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  consumption: z.array(consumptionSchema).optional(),
});
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const productIdSchema = z.object({ productId: z.uuid() });

export const listStockSchema = z.object({ locationId: z.uuid() });

export const adjustStockSchema = z.object({
  productId: z.uuid(),
  locationId: z.uuid(),
  quantityDelta: z
    .number()
    .int()
    .refine((n) => n !== 0, "Enter a non-zero adjustment."),
  reason: z.string().trim().min(1, "A reason is required.").max(500),
});
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

export const lowStockSchema = z.object({ locationId: z.uuid() });
export const expiringSoonSchema = z.object({
  locationId: z.uuid(),
  withinDays: z.number().int().min(1).default(30),
});
export const forecastSchema = z.object({ locationId: z.uuid() });

export const createTransferSchema = z.object({
  productId: z.uuid(),
  fromLocationId: z.uuid(),
  toLocationId: z.uuid(),
  quantity: z.number().int().min(1),
});
export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export const listTransfersSchema = z.object({ locationId: z.uuid().optional() });
