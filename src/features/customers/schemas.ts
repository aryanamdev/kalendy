import { z } from "zod";
import { optionalIsoDate } from "@/lib/zod-helpers";

const optionalEmail = z
  .string()
  .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email.")
  .transform((v) => (v === "" ? undefined : v))
  .optional();

export const createCustomerSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(150),
  email: optionalEmail,
  phone: z.string().trim().max(30).optional(),
  dateOfBirth: optionalIsoDate,
  gender: z.string().trim().max(50).optional(),
  addressLine1: z.string().trim().max(200).optional(),
  addressLine2: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
  country: z.string().trim().max(100).optional(),
  tags: z.array(z.string().trim().min(1)).default([]),
  source: z.string().trim().max(100).optional(),
});
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const updateCustomerSchema = createCustomerSchema.partial().extend({
  customerId: z.uuid(),
  preferences: z.record(z.string(), z.unknown()).optional(),
  aiSummary: z.string().trim().max(4000).optional(),
});
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export const customerIdSchema = z.object({ customerId: z.uuid() });

export const listCustomersSchema = z.object({
  search: z.string().trim().max(150).optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
});
export type ListCustomersInput = z.infer<typeof listCustomersSchema>;

export const updateMedicalSchema = z.object({
  customerId: z.uuid(),
  medicalNotes: z.string().trim().max(4000).optional(),
  allergies: z.array(
    z.object({
      allergen: z.string().trim().min(1).max(150),
      severity: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
      note: z.string().trim().max(500).optional(),
    }),
  ),
});
export type UpdateMedicalInput = z.infer<typeof updateMedicalSchema>;

export const addNoteSchema = z.object({
  customerId: z.uuid(),
  body: z.string().trim().min(1, "Note body is required.").max(4000),
  pinned: z.boolean().default(false),
});
export type AddNoteInput = z.infer<typeof addNoteSchema>;

export const addFileSchema = z.object({
  customerId: z.uuid(),
  fileId: z.uuid(),
  category: z.string().trim().max(50).optional(),
});
export type AddFileInput = z.infer<typeof addFileSchema>;

export const addColorFormulaSchema = z.object({
  customerId: z.uuid(),
  name: z.string().trim().min(1, "Name is required.").max(150),
  formula: z.string().trim().min(1, "Formula is required.").max(2000),
  notes: z.string().trim().max(1000).optional(),
});
export type AddColorFormulaInput = z.infer<typeof addColorFormulaSchema>;

export const addConsentFormSchema = z.object({
  customerId: z.uuid(),
  title: z.string().trim().min(1, "Title is required.").max(200),
  fileId: z.uuid().optional(),
  signedAt: optionalIsoDate,
  status: z.enum(["PENDING", "SIGNED", "EXPIRED"]).default("PENDING"),
});
export type AddConsentFormInput = z.infer<typeof addConsentFormSchema>;

export const addReferralSchema = z.object({
  referrerCustomerId: z.uuid(),
  referredCustomerId: z.uuid(),
});
export type AddReferralInput = z.infer<typeof addReferralSchema>;

export const addReviewSchema = z.object({
  customerId: z.uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional(),
});
export type AddReviewInput = z.infer<typeof addReviewSchema>;

export const addCommunicationSchema = z.object({
  customerId: z.uuid(),
  channel: z.enum(["EMAIL", "SMS", "WHATSAPP", "CALL", "IN_PERSON", "OTHER"]),
  direction: z.enum(["INBOUND", "OUTBOUND"]),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().max(4000).optional(),
});
export type AddCommunicationInput = z.infer<typeof addCommunicationSchema>;

export const adjustLoyaltySchema = z.object({
  customerId: z.uuid(),
  points: z
    .number()
    .int()
    .refine((v) => v !== 0, "Points must be non-zero."),
  reason: z.string().trim().min(1, "Reason is required.").max(300),
});
export type AdjustLoyaltyInput = z.infer<typeof adjustLoyaltySchema>;

export const adjustWalletSchema = z.object({
  customerId: z.uuid(),
  amount: z.number().refine((v) => v !== 0, "Amount must be non-zero."),
  reason: z.string().trim().min(1, "Reason is required.").max(300),
});
export type AdjustWalletInput = z.infer<typeof adjustWalletSchema>;

export const assignMembershipSchema = z.object({
  customerId: z.uuid(),
  membershipPlanId: z.uuid(),
  endsAt: optionalIsoDate,
});
export type AssignMembershipInput = z.infer<typeof assignMembershipSchema>;

export const customerMembershipIdSchema = z.object({ customerMembershipId: z.uuid() });

export const assignPackageSchema = z.object({
  customerId: z.uuid(),
  packageId: z.uuid(),
  expiresAt: optionalIsoDate,
});
export type AssignPackageInput = z.infer<typeof assignPackageSchema>;
