import { z } from "zod";

const lineSchema = z.object({
  productId: z.uuid(),
  quantityOrdered: z.number().int().min(1),
  unitCost: z.number().min(0),
});

export const createPurchaseOrderSchema = z.object({
  locationId: z.uuid(),
  vendorId: z.uuid(),
  lines: z.array(lineSchema).min(1, "Add at least one line item."),
});
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

export const purchaseOrderIdSchema = z.object({ purchaseOrderId: z.uuid() });

export const listPurchaseOrdersSchema = z.object({ locationId: z.uuid().optional() });

const receiveLineSchema = z.object({
  lineId: z.uuid(),
  quantityReceived: z.number().int().min(0),
  expiresAt: z.string().optional(),
});

export const receivePurchaseOrderSchema = z.object({
  purchaseOrderId: z.uuid(),
  lines: z.array(receiveLineSchema).min(1),
});
export type ReceivePurchaseOrderInput = z.infer<typeof receivePurchaseOrderSchema>;
