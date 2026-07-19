import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import * as appointmentsService from "@/features/appointments/server/service";
import type { AddWaitlistEntryInput, PromoteWaitlistEntryInput } from "../schemas";

const WAITLIST_INCLUDE = {
  customer: { select: { id: true, name: true, phone: true, email: true } },
  service: { select: { id: true, name: true, durationMinutes: true } },
  staff: { include: { member: { include: { user: { select: { id: true, name: true } } } } } },
} as const;

export async function listWaitlist(scopedDb: TenantScopedClient, locationId: string) {
  return scopedDb.waitlistEntry.findMany({
    where: { locationId, status: { in: ["WAITING", "NOTIFIED"] } },
    include: WAITLIST_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
}

export async function addWaitlistEntry(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddWaitlistEntryInput,
) {
  const customer = await scopedDb.customer.findFirst({ where: { id: input.customerId } });
  if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });
  const service = await scopedDb.service.findFirst({ where: { id: input.serviceId } });
  if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });

  return scopedDb.$transaction(async (tx) => {
    const entry = await tx.waitlistEntry.create({
      data: {
        organizationId,
        locationId: input.locationId,
        customerId: input.customerId,
        serviceId: input.serviceId,
        staffId: input.staffId,
        preferredStartAfter: input.preferredStartAfter
          ? new Date(input.preferredStartAfter)
          : undefined,
        preferredStartBefore: input.preferredStartBefore
          ? new Date(input.preferredStartBefore)
          : undefined,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "waitlist.entry_added",
      entityType: "WaitlistEntry",
      entityId: entry.id,
      after: { customerId: input.customerId, serviceId: input.serviceId },
    });
    return entry;
  });
}

export async function removeWaitlistEntry(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  waitlistEntryId: string,
) {
  const entry = await scopedDb.waitlistEntry.findFirst({ where: { id: waitlistEntryId } });
  if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: "Waitlist entry not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.waitlistEntry.update({
      where: { id: waitlistEntryId },
      data: { status: "CANCELLED" },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "waitlist.entry_removed",
      entityType: "WaitlistEntry",
      entityId: waitlistEntryId,
    });
  });
}

export async function promoteWaitlistEntry(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: PromoteWaitlistEntryInput,
) {
  const entry = await scopedDb.waitlistEntry.findFirst({ where: { id: input.waitlistEntryId } });
  if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: "Waitlist entry not found." });
  if (entry.status !== "WAITING" && entry.status !== "NOTIFIED") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This waitlist entry is no longer active.",
    });
  }

  const appointment = await appointmentsService.createAppointment(
    scopedDb,
    organizationId,
    actorUserId,
    {
      locationId: entry.locationId,
      customerId: entry.customerId,
      source: "STAFF_BOOKED",
      services: [
        {
          serviceId: entry.serviceId,
          priceOptionId: input.priceOptionId,
          staffId: input.staffId,
          roomId: input.roomId,
          startAt: input.startAt,
          addOnIds: [],
        },
      ],
    },
  );
  const created = Array.isArray(appointment) ? appointment[0]! : appointment;

  return scopedDb.$transaction(async (tx) => {
    await tx.waitlistEntry.update({
      where: { id: input.waitlistEntryId },
      data: { status: "BOOKED" },
    });
    const updated = await tx.appointment.update({
      where: { id: created.id },
      data: { waitlistEntryId: input.waitlistEntryId },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "waitlist.entry_promoted",
      entityType: "WaitlistEntry",
      entityId: input.waitlistEntryId,
      after: { appointmentId: created.id },
    });
    return updated;
  });
}
