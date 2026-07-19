import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

export const dateRangeSchema = z.object({
  locationId: z.uuid(),
  from: isoDate,
  to: isoDate,
});
export type DateRangeInput = z.infer<typeof dateRangeSchema>;
