import { z } from "zod";

export const createCheckoutSessionSchema = z.object({
  planKey: z.string().min(1),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]),
});
