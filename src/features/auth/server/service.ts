import bcrypt from "bcryptjs";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { TRPCError } from "@trpc/server";
import type { UserModel } from "@/generated/prisma/models/User";
import { db } from "@/server/db/client";
import { withPlatformAdminContext, withUserContext } from "@/server/db/org-context";
import {
  createSession,
  destroyAllSessionsForUser,
  destroyOtherSessionsForUser,
  destroySession,
  hasKnownSessionFromIp,
  type CreatedSession,
} from "@/server/auth/session";
import { recordAudit } from "@/server/audit";
import { notifyAccountEmail, sendEmailJob } from "@/server/notify";
import { emailProvider } from "@/server/email";
import { verifyEmailTemplate } from "@/server/email/templates/verify-email";
import { resetPasswordTemplate } from "@/server/email/templates/reset-password";
import { confirmEmailChangeTemplate } from "@/server/email/templates/confirm-email-change";
import {
  accountLockedTemplate,
  newLoginLocationTemplate,
  passwordChangedTemplate,
} from "@/server/email/templates/security-alert";
import { checkPasswordStrength } from "@/lib/password";
import { generateToken, hashToken, encryptSecret, decryptSecret } from "@/lib/crypto";
import { getAppUrl } from "@/lib/app-url";
import {
  loginRateLimiter,
  registerRateLimiter,
  resendVerificationRateLimiter,
  forgotPasswordRateLimiter,
} from "@/lib/rate-limit";
import { lockoutDurationMs } from "./lockout";
import { issueMfaChallenge, verifyMfaChallenge } from "./mfa-challenge";
import type { RegisterInput, LoginInput, ChangePasswordInput, ChangeEmailInput } from "../schemas";

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
const BCRYPT_COST = 12;
// Constant work factor even when the account doesn't exist, so login timing doesn't leak
// whether an email is registered.
const DUMMY_HASH = "$2a$12$C6UzMDM.H6dfI/f/IKcEeOgcE6XUJ9GgUj9L3wjxg7q9j2t6r6Uwq";

function safeUser<T extends { passwordHash: string | null }>(user: T): Omit<T, "passwordHash"> {
  const rest: Partial<Pick<T, "passwordHash">> & Omit<T, "passwordHash"> = { ...user };
  delete rest.passwordHash;
  return rest;
}

async function activateSoleOrgMembership(userId: string, sessionToken: string): Promise<void> {
  const memberships = await withUserContext(userId, (tx) =>
    tx.organizationMember.findMany({
      where: { userId, status: "ACTIVE" },
      select: { organizationId: true },
    }),
  );
  if (memberships.length === 1) {
    await db.session.update({
      where: { sessionToken },
      data: { activeOrganizationId: memberships[0]!.organizationId },
    });
  }
}

export async function registerUser(input: RegisterInput, meta: RequestMeta) {
  if (!registerRateLimiter.consume(meta.ipAddress ?? "unknown")) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many registration attempts. Try again in an hour.",
    });
  }

  const strength = checkPasswordStrength(input.password, [input.name, input.email]);
  if (!strength.isAcceptable) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: strength.warning || "Choose a stronger password.",
    });
  }

  const existing = await db.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "An account with this email already exists.",
    });
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  const rawToken = generateToken();

  const user = await withPlatformAdminContext(async (tx) => {
    const created = await tx.user.create({
      data: { email: input.email, name: input.name, passwordHash },
    });
    await tx.emailVerificationToken.create({
      data: {
        userId: created.id,
        tokenHash: hashToken(rawToken),
        email: created.email,
        expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
      },
    });
    await recordAudit(tx, {
      organizationId: null,
      actorUserId: created.id,
      action: "user.registered",
      entityType: "User",
      entityId: created.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return created;
  });

  const { subject, html, text } = verifyEmailTemplate({
    name: user.name,
    verifyUrl: `${getAppUrl()}/verify-email?token=${rawToken}`,
  });
  await emailProvider.send({ to: user.email, subject, html, text });

  const session = await createSession(user.id, meta);
  return { user: safeUser(user), session };
}

type PublicUser = Omit<UserModel, "passwordHash">;

export type LoginResult =
  | { requiresMfa: true; mfaToken: string }
  | { requiresMfa: false; user: PublicUser; session: CreatedSession };

export async function loginUser(input: LoginInput, meta: RequestMeta): Promise<LoginResult> {
  const rateLimitKey = `${meta.ipAddress ?? "unknown"}:${input.email}`;
  if (!loginRateLimiter.consume(rateLimitKey)) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many sign-in attempts. Try again later.",
    });
  }

  const user = await db.user.findUnique({ where: { email: input.email } });
  const invalidCredentialsError = new TRPCError({
    code: "UNAUTHORIZED",
    message: "Invalid email or password.",
  });

  if (!user || !user.passwordHash) {
    await bcrypt.compare(input.password, DUMMY_HASH);
    throw invalidCredentialsError;
  }

  if (user.status !== "ACTIVE") {
    throw new TRPCError({ code: "FORBIDDEN", message: "This account is suspended." });
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    });
  }

  const passwordValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordValid) {
    const failedLoginCount = user.failedLoginCount + 1;
    const lockMs = lockoutDurationMs(failedLoginCount);
    const lockedUntil = lockMs ? new Date(Date.now() + lockMs) : null;
    await db.user.update({ where: { id: user.id }, data: { failedLoginCount, lockedUntil } });
    await withPlatformAdminContext((tx) =>
      recordAudit(tx, {
        organizationId: null,
        actorUserId: user.id,
        action: "security.login_failed",
        entityType: "User",
        entityId: user.id,
        metadata: { failedLoginCount },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      }),
    );
    if (lockedUntil) {
      const lockedForMinutes = Math.round((lockMs as number) / 60000);
      const job = await notifyAccountEmail(db, {
        userId: user.id,
        category: "security.account_locked",
        email: { to: user.email, ...accountLockedTemplate({ name: user.name, lockedForMinutes }) },
      });
      await sendEmailJob(job);
    }
    throw invalidCredentialsError;
  }

  if (user.mfaEnabled) {
    return { requiresMfa: true, mfaToken: issueMfaChallenge(user.id) };
  }

  return completeLogin(user.id, meta);
}

export async function verifyMfaLogin(mfaToken: string, code: string, meta: RequestMeta) {
  const userId = verifyMfaChallenge(mfaToken);
  if (!userId) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "This sign-in attempt expired. Sign in again.",
    });
  }

  const user = await db.user.findUnique({ where: { id: userId }, include: { mfaMethods: true } });
  const method = user?.mfaMethods.find((m) => m.verifiedAt !== null);
  if (!user || !user.mfaEnabled || !method) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Two-factor authentication error." });
  }

  const totp = new OTPAuth.TOTP({
    issuer: "Appointment OS",
    label: user.email,
    secret: decryptSecret(method.secretEncrypted),
  });
  const delta = totp.validate({ token: code, window: 1 });
  if (delta === null) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid code." });
  }

  return completeLogin(user.id, meta);
}

async function completeLogin(userId: string, meta: RequestMeta) {
  const isNewLocation = meta.ipAddress
    ? !(await hasKnownSessionFromIp(userId, meta.ipAddress))
    : false;

  const session = await createSession(userId, meta);
  const user = await db.user.update({
    where: { id: userId },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
  });

  await withPlatformAdminContext((tx) =>
    recordAudit(tx, {
      organizationId: null,
      actorUserId: user.id,
      action: "user.logged_in",
      entityType: "User",
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    }),
  );

  if (isNewLocation && meta.ipAddress) {
    const job = await notifyAccountEmail(db, {
      userId: user.id,
      category: "security.new_login_location",
      email: {
        to: user.email,
        ...newLoginLocationTemplate({ name: user.name, ipAddress: meta.ipAddress }),
      },
    });
    await sendEmailJob(job);
  }

  await activateSoleOrgMembership(user.id, session.sessionToken);

  return { requiresMfa: false as const, user: safeUser(user), session };
}

export async function logoutUser(sessionToken: string): Promise<void> {
  await destroySession(sessionToken);
}

export async function verifyEmailToken(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const token = await db.emailVerificationToken.findUnique({ where: { tokenHash } });
  if (!token || token.usedAt || token.expiresAt < new Date()) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This verification link is invalid or has expired.",
    });
  }

  const user = await db.user.findUnique({ where: { id: token.userId } });
  if (!user) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "This verification link is invalid." });
  }

  await withPlatformAdminContext(async (tx) => {
    await tx.emailVerificationToken.update({
      where: { id: token.id },
      data: { usedAt: new Date() },
    });

    if (token.email === user.pendingEmail) {
      // Confirming a change to a *different* email than the one currently on the account.
      await tx.user.update({
        where: { id: user.id },
        data: { email: token.email, pendingEmail: null, emailVerified: new Date() },
      });
      await recordAudit(tx, {
        organizationId: null,
        actorUserId: user.id,
        action: "user.email_changed",
        entityType: "User",
        entityId: user.id,
        before: { email: user.email },
        after: { email: token.email },
      });
    } else {
      // Initial verification of the email the account was created/currently sits with.
      await tx.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
      await recordAudit(tx, {
        organizationId: null,
        actorUserId: user.id,
        action: "user.verified_email",
        entityType: "User",
        entityId: user.id,
      });
    }
  });
}

export async function resendVerification(userId: string, meta: RequestMeta): Promise<void> {
  if (!resendVerificationRateLimiter.consume(userId)) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many resend attempts. Try again in an hour.",
    });
  }

  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const targetEmail = user.pendingEmail ?? user.email;
  const rawToken = generateToken();

  await db.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawToken),
      email: targetEmail,
      expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
    },
  });

  const verifyUrl = `${getAppUrl()}/verify-email?token=${rawToken}`;
  const { subject, html, text } =
    targetEmail === user.pendingEmail
      ? confirmEmailChangeTemplate({
          name: user.name,
          confirmUrl: verifyUrl,
          newEmail: targetEmail,
        })
      : verifyEmailTemplate({ name: user.name, verifyUrl });
  await emailProvider.send({ to: targetEmail, subject, html, text });
  void meta;
}

export async function forgotPassword(email: string, meta: RequestMeta): Promise<void> {
  if (!forgotPasswordRateLimiter.consume(email)) {
    // Still anonymized — rate limiting is invisible to the caller either way.
    return;
  }

  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.passwordHash) return; // No enumeration: silent no-op either way.

  const rawToken = generateToken();
  await db.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
    },
  });

  const { subject, html, text } = resetPasswordTemplate({
    name: user.name,
    resetUrl: `${getAppUrl()}/reset-password?token=${rawToken}`,
  });
  await emailProvider.send({ to: user.email, subject, html, text });
  void meta;
}

export async function resetPassword(rawToken: string, newPassword: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const token = await db.passwordResetToken.findUnique({ where: { tokenHash } });
  if (!token || token.usedAt || token.expiresAt < new Date()) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This reset link is invalid or has expired.",
    });
  }

  const user = await db.user.findUniqueOrThrow({ where: { id: token.userId } });
  const strength = checkPasswordStrength(newPassword, [user.name, user.email]);
  if (!strength.isAcceptable) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: strength.warning || "Choose a stronger password.",
    });
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
  await withPlatformAdminContext(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await tx.passwordResetToken.update({ where: { id: token.id }, data: { usedAt: new Date() } });
    await recordAudit(tx, {
      organizationId: null,
      actorUserId: user.id,
      action: "security.password_changed",
      entityType: "User",
      entityId: user.id,
    });
  });

  await destroyAllSessionsForUser(user.id);
  const job = await notifyAccountEmail(db, {
    userId: user.id,
    category: "security.password_changed",
    email: { to: user.email, ...passwordChangedTemplate({ name: user.name }) },
  });
  await sendEmailJob(job);
}

export async function changePassword(
  userId: string,
  currentSessionToken: string,
  input: ChangePasswordInput,
): Promise<void> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.passwordHash || !(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Current password is incorrect." });
  }

  const strength = checkPasswordStrength(input.newPassword, [user.name, user.email]);
  if (!strength.isAcceptable) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: strength.warning || "Choose a stronger password.",
    });
  }

  const passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_COST);
  await withPlatformAdminContext(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await recordAudit(tx, {
      organizationId: null,
      actorUserId: user.id,
      action: "security.password_changed",
      entityType: "User",
      entityId: user.id,
    });
  });

  await destroyOtherSessionsForUser(user.id, currentSessionToken);
  const job = await notifyAccountEmail(db, {
    userId: user.id,
    category: "security.password_changed",
    email: { to: user.email, ...passwordChangedTemplate({ name: user.name }) },
  });
  await sendEmailJob(job);
}

export async function changeEmail(userId: string, input: ChangeEmailInput): Promise<void> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.passwordHash || !(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Current password is incorrect." });
  }

  if (input.newEmail === user.email) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That's already your email." });
  }

  const taken = await db.user.findUnique({ where: { email: input.newEmail } });
  if (taken) {
    throw new TRPCError({ code: "CONFLICT", message: "That email is already in use." });
  }

  const rawToken = generateToken();
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { pendingEmail: input.newEmail } });
    await tx.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawToken),
        email: input.newEmail,
        expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
      },
    });
  });

  const { subject, html, text } = confirmEmailChangeTemplate({
    name: user.name,
    confirmUrl: `${getAppUrl()}/verify-email?token=${rawToken}`,
    newEmail: input.newEmail,
  });
  await emailProvider.send({ to: input.newEmail, subject, html, text });
}

export async function enrollMfa(userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.mfaEnabled) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Two-factor authentication is already enabled.",
    });
  }

  // Self-cleaning: a retried/abandoned enrollment never leaves more than one pending row.
  await db.mfaMethod.deleteMany({ where: { userId, verifiedAt: null } });

  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({ issuer: "Appointment OS", label: user.email, secret });

  await db.mfaMethod.create({
    data: { userId, secretEncrypted: encryptSecret(secret.base32) },
  });

  const qrCodeDataUrl = await QRCode.toDataURL(totp.toString());
  return { secret: secret.base32, qrCodeDataUrl };
}

export async function verifyMfaEnrollment(userId: string, code: string): Promise<void> {
  const method = await db.mfaMethod.findFirst({
    where: { userId, verifiedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!method) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "No pending two-factor enrollment. Start again.",
    });
  }

  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const totp = new OTPAuth.TOTP({
    issuer: "Appointment OS",
    label: user.email,
    secret: decryptSecret(method.secretEncrypted),
  });
  if (totp.validate({ token: code, window: 1 }) === null) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid code." });
  }

  await withPlatformAdminContext(async (tx) => {
    await tx.mfaMethod.update({ where: { id: method.id }, data: { verifiedAt: new Date() } });
    await tx.user.update({ where: { id: userId }, data: { mfaEnabled: true } });
    await recordAudit(tx, {
      organizationId: null,
      actorUserId: userId,
      action: "user.enabled_mfa",
      entityType: "User",
      entityId: userId,
    });
  });
}

export async function disableMfa(userId: string, currentPassword: string): Promise<void> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Current password is incorrect." });
  }

  await withPlatformAdminContext(async (tx) => {
    await tx.mfaMethod.deleteMany({ where: { userId } });
    await tx.user.update({ where: { id: userId }, data: { mfaEnabled: false } });
    await recordAudit(tx, {
      organizationId: null,
      actorUserId: userId,
      action: "user.disabled_mfa",
      entityType: "User",
      entityId: userId,
    });
  });
}

export async function getCurrentUser(userId: string) {
  const user = await withUserContext(userId, (tx) =>
    tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        memberships: {
          where: { status: "ACTIVE" },
          include: { organization: true, role: true },
        },
      },
    }),
  );
  return safeUser(user);
}
