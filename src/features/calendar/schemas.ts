import { z } from "zod";

const filtersSchema = z
  .object({
    staffIds: z.array(z.uuid()).optional(),
    roomIds: z.array(z.uuid()).optional(),
    serviceIds: z.array(z.uuid()).optional(),
    statuses: z.array(z.string()).optional(),
  })
  .optional();

export const createCalendarViewSchema = z.object({
  name: z.string().trim().min(1).max(80),
  viewMode: z.enum(["DAY", "WEEK", "MONTH"]),
  groupBy: z.enum(["STAFF", "ROOM"]),
  filters: filtersSchema,
});
export type CreateCalendarViewInput = z.infer<typeof createCalendarViewSchema>;

export const calendarViewIdSchema = z.object({ viewId: z.uuid() });
