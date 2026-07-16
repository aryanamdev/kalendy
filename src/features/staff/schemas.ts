import { z } from "zod";
import { optionalIsoDate } from "@/lib/zod-helpers";

const employmentTypeSchema = z.enum(["FULL_TIME", "PART_TIME", "CONTRACTOR"]);
const staffStatusSchema = z.enum(["ACTIVE", "ON_LEAVE", "TERMINATED"]);

export const createStaffSchema = z.object({
  memberId: z.uuid(),
  jobTitle: z.string().trim().max(100).optional(),
  employmentType: employmentTypeSchema.default("FULL_TIME"),
  hireDate: optionalIsoDate,
  bio: z.string().trim().max(2000).optional(),
  calendarColor: z
    .string()
    .trim()
    .refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), "Use a 6-digit hex color.")
    .optional(),
});
export type CreateStaffInput = z.infer<typeof createStaffSchema>;

export const updateStaffSchema = z.object({
  staffId: z.uuid(),
  jobTitle: z.string().trim().max(100).optional(),
  employmentType: employmentTypeSchema.optional(),
  status: staffStatusSchema.optional(),
  hireDate: optionalIsoDate,
  bio: z.string().trim().max(2000).optional(),
  calendarColor: z
    .string()
    .trim()
    .refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), "Use a 6-digit hex color.")
    .optional(),
});
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;

export const staffIdSchema = z.object({ staffId: z.uuid() });

export const assignSkillSchema = z.object({
  staffId: z.uuid(),
  skillId: z.uuid(),
  proficiency: z.enum(["BEGINNER", "INTERMEDIATE", "EXPERT"]).default("INTERMEDIATE"),
});
export type AssignSkillInput = z.infer<typeof assignSkillSchema>;

export const unassignSkillSchema = z.object({ staffId: z.uuid(), skillId: z.uuid() });

export const addCertificationSchema = z.object({
  staffId: z.uuid(),
  name: z.string().trim().min(1, "Certification name is required.").max(150),
  issuingBody: z.string().trim().max(150).optional(),
  credentialId: z.string().trim().max(100).optional(),
  issuedAt: optionalIsoDate,
  expiresAt: optionalIsoDate,
  fileId: z.uuid().optional(),
});
export type AddCertificationInput = z.infer<typeof addCertificationSchema>;

export const removeCertificationSchema = z.object({ certificationId: z.uuid() });

export const addDocumentSchema = z.object({
  staffId: z.uuid(),
  fileId: z.uuid(),
  documentType: z.string().trim().min(1, "Document type is required.").max(50),
  expiresAt: optionalIsoDate,
});
export type AddDocumentInput = z.infer<typeof addDocumentSchema>;

export const removeDocumentSchema = z.object({ documentId: z.uuid() });
