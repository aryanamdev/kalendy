import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createCalendarViewSchema, calendarViewIdSchema } from "../schemas";

export const calendarViewsRouter = createTRPCRouter({
  list: permissionProcedure("appointments:view").query(({ ctx }) =>
    service.listCalendarViews(ctx.db, ctx.user.id),
  ),

  create: permissionProcedure("calendar_views:manage")
    .input(createCalendarViewSchema)
    .mutation(({ input, ctx }) =>
      service.createCalendarView(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("calendar_views:manage")
    .input(calendarViewIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteCalendarView(ctx.db, ctx.organization.id, ctx.user.id, input.viewId);
      return { success: true as const };
    }),
});
