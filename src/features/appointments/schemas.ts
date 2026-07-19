import { z } from "zod";

// Required "YYYY-MM-DD" — unlike zod-helpers' optionalIsoDate, these are never bound to a raw
// HTML date input, so there's no "" case to tolerate.
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

export const getAvailabilitySchema = z.object({
  locationId: z.uuid(),
  serviceId: z.uuid(),
  staffId: z.uuid().optional(),
  date: isoDate,
});

export const listAppointmentsSchema = z.object({
  locationId: z.uuid(),
  date: isoDate,
});

export const appointmentIdSchema = z.object({ appointmentId: z.uuid() });

const appointmentServiceInputSchema = z.object({
  serviceId: z.uuid(),
  priceOptionId: z.uuid().optional(),
  staffId: z.uuid(),
  roomId: z.uuid().optional(),
  startAt: z.iso.datetime(),
  addOnIds: z.array(z.uuid()).default([]),
});

export const createAppointmentSchema = z.object({
  locationId: z.uuid(),
  customerId: z.uuid(),
  notes: z.string().trim().max(2000).optional(),
  source: z.enum(["STAFF_BOOKED", "WALK_IN"]).default("STAFF_BOOKED"),
  services: z.array(appointmentServiceInputSchema).min(1, "Add at least one service."),
  recurrence: z
    .object({
      frequency: z.enum(["WEEKLY", "BIWEEKLY", "MONTHLY"]),
      count: z.number().int().min(2).max(52),
    })
    .optional(),
});
export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;

export const rescheduleAppointmentSchema = z.object({
  appointmentId: z.uuid(),
  newStartAt: z.iso.datetime(),
});
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;

export const cancelAppointmentSchema = z.object({
  appointmentId: z.uuid(),
  reason: z.string().trim().max(500).optional(),
});
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;

export const cancelSeriesSchema = z.object({
  recurrenceGroupId: z.uuid(),
  reason: z.string().trim().max(500).optional(),
});
export type CancelSeriesInput = z.infer<typeof cancelSeriesSchema>;

const appointmentStatus = z.enum([
  "SCHEDULED",
  "CONFIRMED",
  "CHECKED_IN",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
]);

export const listRangeSchema = z.object({
  locationId: z.uuid(),
  from: isoDate,
  to: isoDate,
  staffIds: z.array(z.uuid()).optional(),
  roomIds: z.array(z.uuid()).optional(),
  serviceIds: z.array(z.uuid()).optional(),
  statuses: z.array(appointmentStatus).optional(),
});
export type ListRangeInput = z.infer<typeof listRangeSchema>;

export const moveServiceSchema = z.object({
  appointmentServiceId: z.uuid(),
  staffId: z.uuid().optional(),
  roomId: z.uuid().nullable().optional(),
  startAt: z.iso.datetime(),
});
export type MoveServiceInput = z.infer<typeof moveServiceSchema>;

export const resizeServiceSchema = z.object({
  appointmentServiceId: z.uuid(),
  endAt: z.iso.datetime(),
});
export type ResizeServiceInput = z.infer<typeof resizeServiceSchema>;

export const bulkCancelSchema = z.object({
  appointmentIds: z.array(z.uuid()).min(1).max(200),
  reason: z.string().trim().max(500).optional(),
});
export type BulkCancelInput = z.infer<typeof bulkCancelSchema>;

export const dateRangeSchema = z.object({
  locationId: z.uuid(),
  from: isoDate,
  to: isoDate,
});
export type DateRangeInput = z.infer<typeof dateRangeSchema>;
