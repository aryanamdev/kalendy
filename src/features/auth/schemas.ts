import { z } from "zod";
import { PASSWORD_MIN_LENGTH } from "@/lib/password";

export const emailSchema = z.email("Enter a valid email address.").max(255);

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(128, "Password is too long.");

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(100),
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required."),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const verifyEmailSchema = z.object({
  token: z.string().min(1),
});
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required."),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const changeEmailSchema = z.object({
  newEmail: emailSchema,
  currentPassword: z.string().min(1, "Confirm your password to change your email."),
});
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;

export const confirmEmailChangeSchema = z.object({
  token: z.string().min(1),
});
export type ConfirmEmailChangeInput = z.infer<typeof confirmEmailChangeSchema>;

export const verifyMfaEnrollmentSchema = z.object({
  code: z.string().length(6, "Enter the 6-digit code."),
});
export type VerifyMfaEnrollmentInput = z.infer<typeof verifyMfaEnrollmentSchema>;

export const disableMfaSchema = z.object({
  currentPassword: z.string().min(1, "Confirm your password to disable two-factor authentication."),
});
export type DisableMfaInput = z.infer<typeof disableMfaSchema>;
