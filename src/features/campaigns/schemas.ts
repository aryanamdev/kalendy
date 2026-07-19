import { z } from "zod";

export const createCampaignSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required.").max(150),
    channel: z.enum(["EMAIL", "SMS", "WHATSAPP"]),
    audienceType: z.enum(["ALL", "TAG", "BIRTHDAY_MONTH", "INACTIVE_DAYS"]),
    audienceTag: z.string().trim().max(50).optional(),
    audienceInactiveDays: z.number().int().min(1).optional(),
    subject: z.string().trim().max(200).optional(),
    body: z.string().trim().min(1, "Message body is required.").max(5000),
  })
  .refine((v) => v.channel !== "EMAIL" || !!v.subject, {
    message: "Email campaigns need a subject.",
    path: ["subject"],
  })
  .refine((v) => v.audienceType !== "TAG" || !!v.audienceTag, {
    message: "Pick a tag for a tag-based audience.",
    path: ["audienceTag"],
  })
  .refine((v) => v.audienceType !== "INACTIVE_DAYS" || !!v.audienceInactiveDays, {
    message: "Set a number of inactive days.",
    path: ["audienceInactiveDays"],
  });
export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

const audienceFilterSchema = z.object({
  audienceType: z.enum(["ALL", "TAG", "BIRTHDAY_MONTH", "INACTIVE_DAYS"]),
  audienceTag: z.string().trim().max(50).optional(),
  audienceInactiveDays: z.number().int().min(1).optional(),
});
export type AudienceFilterInput = z.infer<typeof audienceFilterSchema>;
export { audienceFilterSchema };

export const campaignIdSchema = z.object({ campaignId: z.uuid() });
