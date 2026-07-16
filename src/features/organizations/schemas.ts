import { z } from "zod";

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(1, "Business name is required.").max(100),
  timezone: z.string().min(1).max(64).default("UTC"),
  defaultCurrency: z
    .string()
    .length(3, "Use a 3-letter currency code, e.g. USD.")
    .toUpperCase()
    .default("USD"),
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens only.")
    .optional(),
  // .refine (not z.url() directly) so an untouched field — submitted by react-hook-form as "",
  // not undefined — is treated as "not provided" rather than a validation error.
  logoUrl: z
    .string()
    .trim()
    .refine((v) => v === "" || z.url().safeParse(v).success, "Enter a valid URL.")
    .nullable()
    .optional(),
  timezone: z.string().min(1).max(64).optional(),
  defaultCurrency: z.string().length(3).toUpperCase().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  brandColor: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v),
      "Use a 6-digit hex color, e.g. #0EA5A4.",
    )
    .nullable()
    .optional(),
  coverImageUrl: z
    .string()
    .trim()
    .refine((v) => v === "" || z.url().safeParse(v).success, "Enter a valid URL.")
    .nullable()
    .optional(),
});
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;

export const switchActiveOrganizationSchema = z.object({
  organizationId: z.uuid(),
});
