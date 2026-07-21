import { TRPCError } from "@trpc/server";
import { db } from "@/server/db/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { NOTIFICATION_CATEGORIES } from "../categories";
import type { z } from "zod";
import type { listNotificationsSchema, updatePreferenceSchema } from "../schemas";

type ListNotificationsInput = z.infer<typeof listNotificationsSchema>;
type UpdatePreferenceInput = z.infer<typeof updatePreferenceSchema>;

export async function listNotifications(
  scopedDb: TenantScopedClient,
  userId: string,
  input: ListNotificationsInput,
) {
  const rows = await scopedDb.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: input.limit + 1,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
  });
  let nextCursor: string | undefined;
  if (rows.length > input.limit) nextCursor = rows.pop()!.id;
  return { rows, nextCursor };
}

export async function unreadCount(scopedDb: TenantScopedClient, userId: string) {
  return scopedDb.notification.count({ where: { userId, readAt: null } });
}

export async function markRead(
  scopedDb: TenantScopedClient,
  userId: string,
  notificationId: string,
) {
  const notification = await scopedDb.notification.findFirst({
    where: { id: notificationId, userId },
  });
  if (!notification) throw new TRPCError({ code: "NOT_FOUND", message: "Notification not found." });
  await scopedDb.notification.update({
    where: { id: notificationId },
    data: { readAt: new Date() },
  });
}

export async function markAllRead(scopedDb: TenantScopedClient, userId: string) {
  await scopedDb.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
}

export async function getPreferences(userId: string) {
  const rows = await db.notificationPreference.findMany({ where: { userId } });
  const byCategory = new Map(rows.map((r) => [r.category, r]));
  return NOTIFICATION_CATEGORIES.map((c) => ({
    category: c.key,
    label: c.label,
    inAppEnabled: byCategory.get(c.key)?.inAppEnabled ?? true,
    emailEnabled: byCategory.get(c.key)?.emailEnabled ?? true,
    pushEnabled: byCategory.get(c.key)?.pushEnabled ?? true,
  }));
}

export async function updatePreference(userId: string, input: UpdatePreferenceInput) {
  await db.notificationPreference.upsert({
    where: { userId_category: { userId, category: input.category } },
    create: {
      userId,
      category: input.category,
      inAppEnabled: input.inAppEnabled,
      emailEnabled: input.emailEnabled,
      pushEnabled: input.pushEnabled,
    },
    update: {
      inAppEnabled: input.inAppEnabled,
      emailEnabled: input.emailEnabled,
      pushEnabled: input.pushEnabled,
    },
  });
}
