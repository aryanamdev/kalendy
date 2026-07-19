import { z } from "zod";

export const listInboxSchema = z.object({
  channel: z.enum(["EMAIL", "SMS", "WHATSAPP", "CALL", "IN_PERSON", "OTHER"]).optional(),
  assignedToUserId: z.uuid().optional(),
  unreadOnly: z.boolean().optional(),
});
export type ListInboxInput = z.infer<typeof listInboxSchema>;

export const sendMessageSchema = z.object({
  customerId: z.uuid(),
  // Real dispatch channels only — logging a CALL/IN_PERSON/OTHER interaction that already
  // happened elsewhere is customers.addCommunication (Phase 5), not this real-send endpoint.
  channel: z.enum(["EMAIL", "SMS", "WHATSAPP"]),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1, "Message body is required.").max(5000),
  fileId: z.uuid().optional(),
  isInternalNote: z.boolean().default(false),
});
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const communicationIdSchema = z.object({ communicationId: z.uuid() });

export const assignThreadSchema = z.object({
  communicationId: z.uuid(),
  assignedToUserId: z.uuid().nullable(),
});
export type AssignThreadInput = z.infer<typeof assignThreadSchema>;
