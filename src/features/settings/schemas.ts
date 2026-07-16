import { z } from "zod";

export const DIGEST_FREQUENCY_KEY = "notifications.digestFrequency";

export const updateSettingsSchema = z.object({
  digestFrequency: z.enum(["daily", "weekly", "off"]),
});
