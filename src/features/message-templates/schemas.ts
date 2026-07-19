import { z } from "zod";

export const createTemplateSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(100),
  body: z.string().trim().min(1, "Body is required.").max(5000),
});
export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;

export const templateIdSchema = z.object({ templateId: z.uuid() });
