import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

export const businessInsightsSchema = z.object({
  locationId: z.uuid(),
  from: isoDate,
  to: isoDate,
});
export type BusinessInsightsInput = z.infer<typeof businessInsightsSchema>;

export const customerSummarySchema = z.object({ customerId: z.uuid() });
export type CustomerSummaryInput = z.infer<typeof customerSummarySchema>;

export const suggestCampaignMessageSchema = z.object({
  name: z.string().trim().min(1),
  channel: z.enum(["EMAIL", "SMS", "WHATSAPP"]),
  audienceType: z.enum(["ALL", "TAG", "BIRTHDAY_MONTH", "INACTIVE_DAYS"]),
});
export type SuggestCampaignMessageInput = z.infer<typeof suggestCampaignMessageSchema>;

export const suggestReplySchema = z.object({ customerId: z.uuid() });
export type SuggestReplyInput = z.infer<typeof suggestReplySchema>;
