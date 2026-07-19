import { z } from "zod";

export const openDrawerSchema = z.object({
  locationId: z.uuid(),
  openingFloat: z.number().min(0),
});
export type OpenDrawerInput = z.infer<typeof openDrawerSchema>;

export const closeDrawerSchema = z.object({
  sessionId: z.uuid(),
  countedAmount: z.number().min(0),
});
export type CloseDrawerInput = z.infer<typeof closeDrawerSchema>;

export const currentDrawerSchema = z.object({ locationId: z.uuid() });
export const listDrawerSessionsSchema = z.object({ locationId: z.uuid() });
