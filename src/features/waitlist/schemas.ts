import { z } from "zod";

export const listWaitlistSchema = z.object({
  locationId: z.uuid(),
});

export const addWaitlistEntrySchema = z.object({
  locationId: z.uuid(),
  customerId: z.uuid(),
  serviceId: z.uuid(),
  staffId: z.uuid().optional(),
  preferredStartAfter: z.iso.datetime().optional(),
  preferredStartBefore: z.iso.datetime().optional(),
});
export type AddWaitlistEntryInput = z.infer<typeof addWaitlistEntrySchema>;

export const waitlistEntryIdSchema = z.object({ waitlistEntryId: z.uuid() });

export const promoteWaitlistEntrySchema = z.object({
  waitlistEntryId: z.uuid(),
  staffId: z.uuid(),
  startAt: z.iso.datetime(),
  priceOptionId: z.uuid().optional(),
  roomId: z.uuid().optional(),
});
export type PromoteWaitlistEntryInput = z.infer<typeof promoteWaitlistEntrySchema>;
