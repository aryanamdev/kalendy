import { TRPCError } from "@trpc/server";
import { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateCalendarViewInput } from "../schemas";

export async function listCalendarViews(scopedDb: TenantScopedClient, actorUserId: string) {
  return scopedDb.calendarSavedView.findMany({
    where: { userId: actorUserId },
    orderBy: { createdAt: "desc" },
  });
}

export async function createCalendarView(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateCalendarViewInput,
) {
  try {
    return await scopedDb.$transaction(async (tx) => {
      const view = await tx.calendarSavedView.create({
        data: {
          organizationId,
          userId: actorUserId,
          name: input.name,
          viewMode: input.viewMode,
          groupBy: input.groupBy,
          filters: input.filters ?? Prisma.JsonNull,
        },
      });
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "calendar_view.created",
        entityType: "CalendarSavedView",
        entityId: view.id,
        after: { name: view.name, viewMode: view.viewMode },
      });
      return view;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "You already have a saved view with that name.",
      });
    }
    throw error;
  }
}

export async function deleteCalendarView(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  viewId: string,
) {
  const view = await scopedDb.calendarSavedView.findFirst({
    where: { id: viewId, userId: actorUserId },
  });
  if (!view) throw new TRPCError({ code: "NOT_FOUND", message: "Saved view not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.calendarSavedView.delete({ where: { id: viewId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "calendar_view.deleted",
      entityType: "CalendarSavedView",
      entityId: viewId,
      before: { name: view.name },
    });
  });
}
