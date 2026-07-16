import { z } from "zod";

export const createSkillSchema = z.object({
  name: z.string().trim().min(1, "Skill name is required.").max(100),
  category: z.string().trim().max(100).optional(),
});
export type CreateSkillInput = z.infer<typeof createSkillSchema>;

export const updateSkillSchema = z.object({
  skillId: z.uuid(),
  name: z.string().trim().min(1).max(100).optional(),
  category: z.string().trim().max(100).optional(),
});
export type UpdateSkillInput = z.infer<typeof updateSkillSchema>;

export const skillIdSchema = z.object({ skillId: z.uuid() });
