import { createTRPCRouter, orgProcedure, protectedProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { listNotificationsSchema, markReadSchema, updatePreferenceSchema } from "../schemas";

export const notificationsRouter = createTRPCRouter({
  // Scoped to the caller's active organization — see server/notify.ts's module docstring for why
  // notifications aren't a cross-org unified inbox in Phase 1.
  list: orgProcedure
    .input(listNotificationsSchema)
    .query(({ input, ctx }) => service.listNotifications(ctx.db, ctx.user.id, input)),

  unreadCount: orgProcedure.query(({ ctx }) => service.unreadCount(ctx.db, ctx.user.id)),

  markRead: orgProcedure.input(markReadSchema).mutation(async ({ input, ctx }) => {
    await service.markRead(ctx.db, ctx.user.id, input.notificationId);
    return { success: true as const };
  }),

  markAllRead: orgProcedure.mutation(async ({ ctx }) => {
    await service.markAllRead(ctx.db, ctx.user.id);
    return { success: true as const };
  }),

  getPreferences: protectedProcedure.query(({ ctx }) => service.getPreferences(ctx.user.id)),

  updatePreferences: protectedProcedure
    .input(updatePreferenceSchema)
    .mutation(async ({ input, ctx }) => {
      await service.updatePreference(ctx.user.id, input);
      return { success: true as const };
    }),
});
