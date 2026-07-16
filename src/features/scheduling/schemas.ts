import { z } from "zod";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const getStaffWorkingHoursSchema = z.object({ staffId: z.uuid(), locationId: z.uuid() });

const staffWorkingHourRowSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    isOff: z.boolean().default(true),
    startTime: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
    endTime: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
    breakStart: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
    breakEnd: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
  })
  .refine((row) => row.isOff || (row.startTime !== undefined && row.endTime !== undefined), {
    message: "Start and end time are required unless the day is off.",
    path: ["startTime"],
  })
  .refine((row) => row.isOff || !row.startTime || !row.endTime || row.startTime < row.endTime, {
    message: "Start time must be before end time.",
    path: ["endTime"],
  });

export const updateStaffWorkingHoursSchema = z.object({
  staffId: z.uuid(),
  locationId: z.uuid(),
  hours: z.array(staffWorkingHourRowSchema).length(7, "Provide all 7 days of the week."),
});
export type UpdateStaffWorkingHoursInput = z.infer<typeof updateStaffWorkingHoursSchema>;

export const listShiftsSchema = z.object({
  staffId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  dateFrom: z.iso.date(),
  dateTo: z.iso.date(),
});
export type ListShiftsInput = z.infer<typeof listShiftsSchema>;

export const createShiftSchema = z
  .object({
    staffId: z.uuid(),
    locationId: z.uuid(),
    date: z.iso.date(),
    startTime: z.string().regex(TIME_RE, "Use 24h HH:mm format."),
    endTime: z.string().regex(TIME_RE, "Use 24h HH:mm format."),
    breakStart: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
    breakEnd: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.startTime < v.endTime, {
    message: "Start time must be before end time.",
    path: ["endTime"],
  });
export type CreateShiftInput = z.infer<typeof createShiftSchema>;

export const updateShiftSchema = z.object({
  shiftId: z.uuid(),
  startTime: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
  endTime: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
  breakStart: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
  breakEnd: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
  status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]).optional(),
  notes: z.string().trim().max(500).optional(),
});
export type UpdateShiftInput = z.infer<typeof updateShiftSchema>;

export const shiftIdSchema = z.object({ shiftId: z.uuid() });
