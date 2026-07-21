import { z } from "zod";

export const webhookEventType = z.enum([
  "APPOINTMENT_CANCELLED",
  "APPOINTMENT_COMPLETED",
  "CUSTOMER_CREATED",
  "ORDER_COMPLETED",
  "LOW_STOCK",
]);

export const createWebhookSchema = z.object({
  url: z.string().trim().url("Enter a valid URL."),
  eventTypes: z.array(webhookEventType).min(1, "Select at least one event."),
});

export const webhookIdSchema = z.object({ webhookEndpointId: z.uuid() });

export const toggleWebhookSchema = z.object({
  webhookEndpointId: z.uuid(),
  isActive: z.boolean(),
});
