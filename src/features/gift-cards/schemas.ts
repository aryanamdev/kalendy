import { z } from "zod";

export const createGiftCardProductSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(100),
  value: z.number().min(1),
});
export type CreateGiftCardProductInput = z.infer<typeof createGiftCardProductSchema>;

export const updateGiftCardProductSchema = z.object({
  giftCardProductId: z.uuid(),
  name: z.string().trim().min(1).max(100).optional(),
  value: z.number().min(1).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});
export type UpdateGiftCardProductInput = z.infer<typeof updateGiftCardProductSchema>;

export const giftCardProductIdSchema = z.object({ giftCardProductId: z.uuid() });

export const issueGiftCardSchema = z.object({
  value: z.number().min(1),
  customerId: z.uuid().optional(),
});
export type IssueGiftCardInput = z.infer<typeof issueGiftCardSchema>;

export const giftCardCodeSchema = z.object({ code: z.string().trim().min(1) });
