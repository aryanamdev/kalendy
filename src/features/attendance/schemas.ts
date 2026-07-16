import { z } from "zod";

export const listAttendanceSchema = z.object({
  staffId: z.uuid().optional(),
  dateFrom: z.iso.date(),
  dateTo: z.iso.date(),
});
export type ListAttendanceInput = z.infer<typeof listAttendanceSchema>;

export const setAttendanceStatusSchema = z.object({
  staffId: z.uuid(),
  date: z.iso.date(),
  status: z.enum(["PRESENT", "ABSENT", "LATE", "HALF_DAY"]),
  notes: z.string().trim().max(500).optional(),
});
export type SetAttendanceStatusInput = z.infer<typeof setAttendanceStatusSchema>;
