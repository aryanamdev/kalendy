import { z } from "zod";
import { createTRPCRouter, publicProcedure, protectedProcedure } from "@/server/api/trpc";
import { getClientIp, getUserAgent } from "@/lib/request-info";
import { serializeSessionCookie, serializeSessionCookieClear } from "@/server/auth/session";
import * as authService from "./service";
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  changeEmailSchema,
  confirmEmailChangeSchema,
  verifyMfaEnrollmentSchema,
  disableMfaSchema,
} from "../schemas";

function requestMeta(req: Request) {
  return { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
}

export const authRouter = createTRPCRouter({
  register: publicProcedure.input(registerSchema).mutation(async ({ input, ctx }) => {
    const { user, session } = await authService.registerUser(input, requestMeta(ctx.req));
    ctx.resHeaders.append("Set-Cookie", serializeSessionCookie(session));
    return { user };
  }),

  login: publicProcedure.input(loginSchema).mutation(async ({ input, ctx }) => {
    const result = await authService.loginUser(input, requestMeta(ctx.req));
    if (result.requiresMfa) {
      return result;
    }
    ctx.resHeaders.append("Set-Cookie", serializeSessionCookie(result.session));
    return { requiresMfa: false as const, user: result.user };
  }),

  verifyMfaLogin: publicProcedure
    .input(z.object({ mfaToken: z.string().min(1), code: z.string().length(6) }))
    .mutation(async ({ input, ctx }) => {
      const result = await authService.verifyMfaLogin(
        input.mfaToken,
        input.code,
        requestMeta(ctx.req),
      );
      ctx.resHeaders.append("Set-Cookie", serializeSessionCookie(result.session));
      return { user: result.user };
    }),

  logout: protectedProcedure.mutation(async ({ ctx }) => {
    await authService.logoutUser(ctx.session.sessionToken);
    ctx.resHeaders.append("Set-Cookie", serializeSessionCookieClear());
    return { success: true as const };
  }),

  verifyEmail: publicProcedure.input(verifyEmailSchema).mutation(async ({ input }) => {
    await authService.verifyEmailToken(input.token);
    return { success: true as const };
  }),

  resendVerification: protectedProcedure.mutation(async ({ ctx }) => {
    await authService.resendVerification(ctx.user.id, requestMeta(ctx.req));
    return { success: true as const };
  }),

  forgotPassword: publicProcedure.input(forgotPasswordSchema).mutation(async ({ input, ctx }) => {
    await authService.forgotPassword(input.email, requestMeta(ctx.req));
    return { success: true as const };
  }),

  resetPassword: publicProcedure.input(resetPasswordSchema).mutation(async ({ input }) => {
    await authService.resetPassword(input.token, input.password);
    return { success: true as const };
  }),

  changePassword: protectedProcedure
    .input(changePasswordSchema)
    .mutation(async ({ input, ctx }) => {
      await authService.changePassword(ctx.user.id, ctx.session.sessionToken, input);
      return { success: true as const };
    }),

  changeEmail: protectedProcedure.input(changeEmailSchema).mutation(async ({ input, ctx }) => {
    await authService.changeEmail(ctx.user.id, input);
    return { success: true as const };
  }),

  confirmEmailChange: publicProcedure
    .input(confirmEmailChangeSchema)
    .mutation(async ({ input }) => {
      await authService.verifyEmailToken(input.token);
      return { success: true as const };
    }),

  enrollMfa: protectedProcedure.mutation(async ({ ctx }) => {
    return authService.enrollMfa(ctx.user.id);
  }),

  verifyMfaEnrollment: protectedProcedure
    .input(verifyMfaEnrollmentSchema)
    .mutation(async ({ input, ctx }) => {
      await authService.verifyMfaEnrollment(ctx.user.id, input.code);
      return { success: true as const };
    }),

  disableMfa: protectedProcedure.input(disableMfaSchema).mutation(async ({ input, ctx }) => {
    await authService.disableMfa(ctx.user.id, input.currentPassword);
    return { success: true as const };
  }),

  me: protectedProcedure.query(async ({ ctx }) => {
    const user = await authService.getCurrentUser(ctx.user.id);
    return { ...user, activeOrganizationId: ctx.session.activeOrganizationId };
  }),
});
