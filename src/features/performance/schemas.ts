import { z } from "zod";

export const listTargetsSchema = z.object({ staffId: z.uuid() });

export const setTargetSchema = z
  .object({
    staffId: z.uuid(),
    metric: z.enum(["REVENUE", "BOOKINGS"]),
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
    // REVENUE is dollars (converted to minor units server-side); BOOKINGS is a raw count.
    targetValue: z.number().min(0),
  })
  .refine((v) => v.periodStart <= v.periodEnd, {
    message: "Period end must be on or after the period start.",
    path: ["periodEnd"],
  });
export type SetTargetInput = z.infer<typeof setTargetSchema>;

export const targetIdSchema = z.object({ targetId: z.uuid() });

export const listReviewsSchema = z.object({ staffId: z.uuid() });

export const addReviewSchema = z
  .object({
    staffId: z.uuid(),
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
    rating: z.number().int().min(1).max(5),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.periodStart <= v.periodEnd, {
    message: "Period end must be on or after the period start.",
    path: ["periodEnd"],
  });
export type AddReviewInput = z.infer<typeof addReviewSchema>;
