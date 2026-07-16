import { TRPCError } from "@trpc/server";
import { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { assertLocationInOrg } from "@/features/locations/server/service";
import { slugify } from "@/lib/slug";
import type { UpdateOnlineBookingInput } from "../schemas";

const DEFAULTS = {
  isEnabled: false,
  bookingWindowDays: 30,
  minNoticeMinutes: 60,
  cancellationWindowHours: 24,
  requireDeposit: false,
};

/**
 * Returns the persisted settings row, or an in-memory default-shaped object if the org has never
 * configured online booking for this location yet — the settings UI always has something to
 * render, and no row is written until the org actually saves a change (phase-2-business-setup.md
 * §4.5).
 */
export async function getOnlineBookingSettings(scopedDb: TenantScopedClient, locationId: string) {
  const location = await scopedDb.location.findFirst({
    where: { id: locationId, deletedAt: null },
    select: { id: true, slug: true, organizationId: true },
  });
  if (!location) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Location not found." });
  }

  const existing = await scopedDb.onlineBookingSetting.findFirst({ where: { locationId } });
  if (existing) return existing;

  return {
    id: null,
    locationId,
    organizationId: location.organizationId,
    widgetSlug: slugify(location.slug),
    ...DEFAULTS,
    createdAt: null,
    updatedAt: null,
  };
}

export async function updateOnlineBookingSettings(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateOnlineBookingInput,
) {
  await assertLocationInOrg(scopedDb, input.locationId);

  try {
    return await scopedDb.$transaction(async (tx) => {
      const setting = await tx.onlineBookingSetting.upsert({
        where: { locationId: input.locationId },
        create: {
          organizationId,
          locationId: input.locationId,
          isEnabled: input.isEnabled,
          widgetSlug: input.widgetSlug,
          bookingWindowDays: input.bookingWindowDays,
          minNoticeMinutes: input.minNoticeMinutes,
          cancellationWindowHours: input.cancellationWindowHours,
          requireDeposit: input.requireDeposit,
        },
        update: {
          isEnabled: input.isEnabled,
          widgetSlug: input.widgetSlug,
          bookingWindowDays: input.bookingWindowDays,
          minNoticeMinutes: input.minNoticeMinutes,
          cancellationWindowHours: input.cancellationWindowHours,
          requireDeposit: input.requireDeposit,
        },
      });
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "online_booking.updated",
        entityType: "OnlineBookingSetting",
        entityId: setting.id,
        after: { isEnabled: setting.isEnabled, widgetSlug: setting.widgetSlug },
      });
      return setting;
    });
  } catch (error) {
    // widgetSlug is unique platform-wide (it's a public URL segment), not per-org — a tenant-scoped
    // pre-check can't see other orgs' rows under RLS, so the unique-constraint violation is the
    // actual source of truth here, translated into a friendly conflict error.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "That booking URL is already taken. Try a different one.",
      });
    }
    throw error;
  }
}
