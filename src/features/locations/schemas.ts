import { z } from "zod";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const locationProfileSchema = z.object({
  name: z.string().trim().min(1, "Location name is required.").max(100),
  // .refine (not .min) so an untouched field — submitted by react-hook-form as "", not undefined
  // — falls back to the organization's timezone (service.ts) instead of failing validation.
  timezone: z
    .string()
    .trim()
    .refine((v) => v === "" || v.length <= 64, "Timezone name is too long.")
    .transform((v) => (v === "" ? undefined : v))
    .optional(),
  address1: z.string().trim().max(200).optional(),
  address2: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
  // .refine (not .length) so an untouched field — submitted by react-hook-form as "", not
  // undefined — is treated as "not provided" rather than a validation error.
  country: z
    .string()
    .trim()
    .refine((v) => v === "" || v.length === 2, "Use a 2-letter country code, e.g. US.")
    .transform((v) => v.toUpperCase())
    .optional(),
  phone: z.string().trim().max(30).optional(),
  email: z
    .string()
    .trim()
    .max(255)
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email.")
    .optional(),
});
export type LocationProfileInput = z.infer<typeof locationProfileSchema>;

export const createLocationSchema = locationProfileSchema;
export type CreateLocationInput = z.infer<typeof createLocationSchema>;

export const updateLocationSchema = locationProfileSchema.partial().extend({
  locationId: z.uuid(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;

export const locationIdSchema = z.object({ locationId: z.uuid() });

const workingHourRowSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    isClosed: z.boolean().default(false),
    openTime: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
    closeTime: z.string().regex(TIME_RE, "Use 24h HH:mm format.").optional(),
  })
  .refine((row) => row.isClosed || (row.openTime !== undefined && row.closeTime !== undefined), {
    message: "Open and close time are required unless the day is closed.",
    path: ["openTime"],
  })
  .refine(
    (row) => row.isClosed || !row.openTime || !row.closeTime || row.openTime < row.closeTime,
    {
      message: "Open time must be before close time.",
      path: ["closeTime"],
    },
  );

export const updateWorkingHoursSchema = z.object({
  locationId: z.uuid(),
  hours: z.array(workingHourRowSchema).length(7, "Provide all 7 days of the week."),
});
export type UpdateWorkingHoursInput = z.infer<typeof updateWorkingHoursSchema>;

export const addHolidaySchema = z.object({
  locationId: z.uuid(),
  name: z.string().trim().min(1, "Holiday name is required.").max(100),
  date: z.iso.date(),
  isRecurringAnnually: z.boolean().default(false),
});
export type AddHolidayInput = z.infer<typeof addHolidaySchema>;

export const removeHolidaySchema = z.object({ holidayId: z.uuid() });
