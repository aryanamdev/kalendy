import { z } from "zod";

export const getOnlineBookingSchema = z.object({ locationId: z.uuid() });

export const updateOnlineBookingSchema = z.object({
  locationId: z.uuid(),
  isEnabled: z.boolean(),
  widgetSlug: z
    .string()
    .trim()
    .min(3, "Must be at least 3 characters.")
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens only."),
  bookingWindowDays: z.number().int().min(1).max(365),
  minNoticeMinutes: z.number().int().min(0).max(43_200),
  cancellationWindowHours: z.number().int().min(0).max(720),
  requireDeposit: z.boolean(),
});
export type UpdateOnlineBookingInput = z.infer<typeof updateOnlineBookingSchema>;
