import { z } from "zod";

export const listNotificationsSchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.number().int().min(1).max(100).default(20),
});

export const markReadSchema = z.object({
  notificationId: z.uuid(),
});

export const updatePreferenceSchema = z.object({
  category: z.string().min(1),
  inAppEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  pushEnabled: z.boolean(),
});
