import { emailProvider, type SendEmailParams } from "@/server/email";

/**
 * Hand-rolled minimal shape, not `Pick<PrismaClient, ...>` — see the identical note in
 * server/audit.ts on why a Prisma Client Extension's generated type doesn't unify with the base
 * client's through `Pick`.
 */
interface NotifyClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see the doc comment above.
  notification: { create: (args: { data: any }) => Promise<unknown> };
  notificationPreference: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see the doc comment above.
    findUnique: (args: { where: any }) => Promise<{
      inAppEnabled: boolean;
      emailEnabled: boolean;
    } | null>;
  };
}

/**
 * Notification dispatch — ARCHITECTURE.md §9, phase-1-foundation.md §4.7. Two channels
 * (in-app, email), gated per-category by `NotificationPreference` (defaulted true/true when no
 * row exists yet — a preference row is only created lazily, the first time a user changes it).
 *
 * In-app rows are written inside the caller's transaction (so a notification and the mutation
 * that caused it commit/roll back together); email is a network call and must never happen
 * inside an open DB transaction, so `notify()` returns an `EmailJob` for the caller to send via
 * `sendEmailJob()` after the transaction has committed.
 *
 * `Notification.organizationId` is RLS-restricted to org members / platform admins (see the
 * init migration) — there is no "visible to just one user regardless of org" row. Categories
 * that fire before the actor has an org context (pre-org security events) are therefore
 * email-only in Phase 1: a deliberate scoping decision, not an oversight.
 */
export interface EmailJob {
  to: string;
  subject: string;
  html: string;
  text: string;
}

async function getPreference(
  db: NotifyClient,
  userId: string,
  category: string,
): Promise<{ inAppEnabled: boolean; emailEnabled: boolean }> {
  const pref = await db.notificationPreference.findUnique({
    where: { userId_category: { userId, category } },
  });
  return pref ?? { inAppEnabled: true, emailEnabled: true };
}

export async function notifyOrgMember(
  tx: NotifyClient,
  params: {
    userId: string;
    organizationId: string;
    category: string;
    title: string;
    body: string;
    linkUrl?: string;
    email?: SendEmailParams;
  },
): Promise<EmailJob | null> {
  const pref = await getPreference(tx, params.userId, params.category);

  if (pref.inAppEnabled) {
    await tx.notification.create({
      data: {
        userId: params.userId,
        organizationId: params.organizationId,
        category: params.category,
        title: params.title,
        body: params.body,
        linkUrl: params.linkUrl,
      },
    });
  }

  if (pref.emailEnabled && params.email) {
    return { ...params.email };
  }
  return null;
}

/** Email-only, pre-org-context security notifications — see the module docstring. */
export async function notifyAccountEmail(
  db: NotifyClient,
  params: { userId: string; category: string; email: SendEmailParams },
): Promise<EmailJob | null> {
  const pref = await getPreference(db, params.userId, params.category);
  if (pref.emailEnabled) {
    return { ...params.email };
  }
  return null;
}

export async function sendEmailJob(job: EmailJob | null): Promise<void> {
  if (!job) return;
  await emailProvider.send(job);
}
