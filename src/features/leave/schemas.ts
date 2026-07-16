import { z } from "zod";

export const requestLeaveSchema = z
  .object({
    type: z.enum(["VACATION", "SICK", "UNPAID", "OTHER"]),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.startDate <= v.endDate, {
    message: "End date must be on or after the start date.",
    path: ["endDate"],
  });
export type RequestLeaveInput = z.infer<typeof requestLeaveSchema>;

export const listLeaveSchema = z.object({
  staffId: z.uuid().optional(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
});
export type ListLeaveInput = z.infer<typeof listLeaveSchema>;

export const leaveRequestIdSchema = z.object({ leaveRequestId: z.uuid() });
