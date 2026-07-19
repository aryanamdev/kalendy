import { z } from "zod";

const triggerType = z.enum([
  "APPOINTMENT_CANCELLED",
  "APPOINTMENT_COMPLETED",
  "CUSTOMER_CREATED",
  "ORDER_COMPLETED",
  "LOW_STOCK",
]);

const actionSchema = z.discriminatedUnion("actionType", [
  z.object({
    actionType: z.literal("NOTIFY_OWNER"),
    message: z.string().trim().max(500).optional(),
  }),
  z.object({
    actionType: z.literal("SEND_CUSTOMER_MESSAGE"),
    channel: z.enum(["EMAIL", "SMS", "WHATSAPP"]),
    message: z.string().trim().min(1).max(2000),
  }),
  z.object({ actionType: z.literal("ADD_CUSTOMER_TAG"), tag: z.string().trim().min(1).max(50) }),
  z.object({ actionType: z.literal("NOTIFY_WAITLIST") }),
]);

export const createWorkflowSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(150),
  triggerType,
  actions: z.array(actionSchema).min(1, "Add at least one action."),
});
export type CreateWorkflowInput = z.infer<typeof createWorkflowSchema>;

export const workflowIdSchema = z.object({ workflowId: z.uuid() });

export const toggleWorkflowSchema = z.object({ workflowId: z.uuid(), isActive: z.boolean() });
