import { z } from "zod";

export const listAuditLogsSchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.number().int().min(1).max(100).default(50),
  entityType: z.string().max(100).optional(),
  action: z.string().max(100).optional(),
});
export type ListAuditLogsInput = z.infer<typeof listAuditLogsSchema>;
