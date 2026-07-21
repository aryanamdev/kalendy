import { TRPCError } from "@trpc/server";
import { v7 as uuidv7 } from "uuid";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { runWorkflows } from "@/server/automation/run";
import { dispatchWebhooks } from "@/server/webhooks/dispatch";
import { computeAvailableSlots, type TimeRange } from "./availability";
import type {
  CreateAppointmentInput,
  RescheduleAppointmentInput,
  CancelAppointmentInput,
  CancelSeriesInput,
  ListRangeInput,
  MoveServiceInput,
  ResizeServiceInput,
  BulkCancelInput,
  DateRangeInput,
} from "../schemas";

// ponytail: this app stores DateTime as naive UTC timestamps everywhere (no @db.Timestamptz
// anywhere in the schema — see phase-6-booking-engine.md §1's EXCLUDE-constraint note), so "date"
// here is treated as a UTC calendar day rather than converted through Location.timezone. Proper
// per-location timezone boundaries are a real gap, but one that predates this phase and spans the
// whole app — not something to silently half-fix in one router.
function dateOnlyToUTC(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function dayOfWeekUTC(isoDate: string): number {
  return dateOnlyToUTC(isoDate).getUTCDay();
}

function hhmm(date: Date): string {
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
}

/**
 * Postgres raises SQLSTATE 23P01 (exclusion_violation) for the EXCLUDE constraints — Prisma
 * doesn't map that to one of its own named error codes the way it does for unique/FK violations,
 * so the reliable signal is the raw driver error surfacing through, not a `PrismaClientKnownRequestError` code.
 */
function isExclusionViolation(error: unknown): boolean {
  return error instanceof Error && /exclusion constraint/i.test(error.message);
}

const APPOINTMENT_INCLUDE = {
  customer: { select: { id: true, name: true, phone: true, email: true } },
  services: {
    orderBy: { sortOrder: "asc" as const },
    include: {
      service: { select: { id: true, name: true } },
      priceOption: true,
      staff: { include: { member: { include: { user: { select: { id: true, name: true } } } } } },
      room: true,
      addOns: { include: { addOn: true } },
    },
  },
} as const;

export async function listAppointments(
  scopedDb: TenantScopedClient,
  locationId: string,
  isoDate: string,
) {
  const dayStart = dateOnlyToUTC(isoDate);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  return scopedDb.appointment.findMany({
    where: { locationId, startAt: { gte: dayStart, lt: dayEnd } },
    include: APPOINTMENT_INCLUDE,
    orderBy: { startAt: "asc" },
  });
}

export async function getAppointment(scopedDb: TenantScopedClient, appointmentId: string) {
  const appointment = await scopedDb.appointment.findFirst({
    where: { id: appointmentId },
    include: APPOINTMENT_INCLUDE,
  });
  if (!appointment) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found." });
  return appointment;
}

/** Shift (a specific-date assignment) overrides the recurring StaffWorkingHour for that weekday. */
async function resolveStaffWindow(
  scopedDb: TenantScopedClient,
  staffId: string,
  locationId: string,
  isoDate: string,
): Promise<TimeRange | null> {
  const shift = await scopedDb.shift.findFirst({
    where: { staffId, locationId, date: dateOnlyToUTC(isoDate) },
  });
  if (shift) {
    return shift.status === "SCHEDULED" ? { start: shift.startTime, end: shift.endTime } : null;
  }
  const weekly = await scopedDb.staffWorkingHour.findFirst({
    where: { staffId, locationId, dayOfWeek: dayOfWeekUTC(isoDate) },
  });
  if (!weekly || weekly.isOff || !weekly.startTime || !weekly.endTime) return null;
  return { start: weekly.startTime, end: weekly.endTime };
}

async function resolveStaffBreak(
  scopedDb: TenantScopedClient,
  staffId: string,
  locationId: string,
  isoDate: string,
): Promise<TimeRange | null> {
  const weekly = await scopedDb.staffWorkingHour.findFirst({
    where: { staffId, locationId, dayOfWeek: dayOfWeekUTC(isoDate) },
  });
  if (!weekly?.breakStart || !weekly.breakEnd) return null;
  return { start: weekly.breakStart, end: weekly.breakEnd };
}

async function resolveLocationWindow(
  scopedDb: TenantScopedClient,
  locationId: string,
  isoDate: string,
): Promise<TimeRange | null> {
  const hours = await scopedDb.workingHour.findFirst({
    where: { locationId, dayOfWeek: dayOfWeekUTC(isoDate) },
  });
  if (!hours || hours.isClosed || !hours.openTime || !hours.closeTime) return null;
  return { start: hours.openTime, end: hours.closeTime };
}

async function isStaffOnLeave(
  scopedDb: TenantScopedClient,
  staffId: string,
  isoDate: string,
): Promise<boolean> {
  const date = dateOnlyToUTC(isoDate);
  const leave = await scopedDb.leaveRequest.findFirst({
    where: { staffId, status: "APPROVED", startDate: { lte: date }, endDate: { gte: date } },
  });
  return leave !== null;
}

async function bookedRangesForStaff(
  scopedDb: TenantScopedClient,
  staffId: string,
  isoDate: string,
): Promise<TimeRange[]> {
  const dayStart = dateOnlyToUTC(isoDate);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const rows = await scopedDb.appointmentService.findMany({
    where: {
      staffId,
      startAt: { gte: dayStart, lt: dayEnd },
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
    },
  });
  return rows.map((r) => ({ start: hhmm(r.startAt), end: hhmm(r.endAt) }));
}

async function candidateStaffForService(
  scopedDb: TenantScopedClient,
  serviceId: string,
  locationId: string,
  staffId?: string,
) {
  if (staffId) {
    const staff = await scopedDb.staffProfile.findFirst({
      where: { id: staffId, status: "ACTIVE" },
      include: { member: { include: { user: { select: { id: true, name: true } } } } },
    });
    return staff ? [staff] : [];
  }

  const requirements = await scopedDb.serviceSkillRequirement.findMany({ where: { serviceId } });
  const workingAtLocation = await scopedDb.staffWorkingHour.findMany({
    where: { locationId },
    select: { staffId: true },
  });
  const staffIds = [...new Set(workingAtLocation.map((w) => w.staffId))];
  if (staffIds.length === 0) return [];

  const staff = await scopedDb.staffProfile.findMany({
    where: { id: { in: staffIds }, status: "ACTIVE" },
    include: {
      member: { include: { user: { select: { id: true, name: true } } } },
      skills: true,
    },
  });

  if (requirements.length === 0) return staff;
  const requiredSkillIds = new Set(requirements.map((r) => r.skillId));
  return staff.filter((s) => {
    const owned = new Set(s.skills.map((sk) => sk.skillId));
    return [...requiredSkillIds].every((id) => owned.has(id));
  });
}

export async function getAvailability(
  scopedDb: TenantScopedClient,
  params: { locationId: string; serviceId: string; staffId?: string; date: string },
) {
  const service = await scopedDb.service.findFirst({ where: { id: params.serviceId } });
  if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });

  const locationWindow = await resolveLocationWindow(scopedDb, params.locationId, params.date);
  const candidates = await candidateStaffForService(
    scopedDb,
    params.serviceId,
    params.locationId,
    params.staffId,
  );

  const results = [];
  for (const staff of candidates) {
    const [staffWindow, staffBreak, onLeave, bookedRanges] = await Promise.all([
      resolveStaffWindow(scopedDb, staff.id, params.locationId, params.date),
      resolveStaffBreak(scopedDb, staff.id, params.locationId, params.date),
      isStaffOnLeave(scopedDb, staff.id, params.date),
      bookedRangesForStaff(scopedDb, staff.id, params.date),
    ]);
    const slots = onLeave
      ? []
      : computeAvailableSlots({
          durationMinutes: service.durationMinutes,
          bufferBeforeMinutes: service.bufferBeforeMinutes,
          bufferAfterMinutes: service.bufferAfterMinutes,
          locationOpen: locationWindow,
          staffWorking: staffWindow,
          staffBreak,
          bookedRanges,
        });
    if (slots.length > 0) {
      results.push({ staffId: staff.id, staffName: staff.member.user.name, slots });
    }
  }
  return results;
}

async function buildServiceLines(
  scopedDb: TenantScopedClient,
  services: CreateAppointmentInput["services"],
) {
  const lines = [];
  for (const [index, input] of services.entries()) {
    const service = await scopedDb.service.findFirst({ where: { id: input.serviceId } });
    if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });

    let durationMinutes = service.durationMinutes;
    let priceMinor = service.priceMinor;
    if (input.priceOptionId) {
      const option = await scopedDb.servicePriceOption.findFirst({
        where: { id: input.priceOptionId, serviceId: input.serviceId },
      });
      if (!option) throw new TRPCError({ code: "NOT_FOUND", message: "Price option not found." });
      durationMinutes = option.durationMinutes;
      priceMinor = option.priceMinor;
    }

    const addOns = input.addOnIds.length
      ? await scopedDb.serviceAddOn.findMany({ where: { id: { in: input.addOnIds } } })
      : [];

    const startAt = new Date(input.startAt);
    const endAt = new Date(startAt.getTime() + durationMinutes * 60 * 1000);

    lines.push({
      serviceId: input.serviceId,
      priceOptionId: input.priceOptionId,
      staffId: input.staffId,
      roomId: input.roomId,
      startAt,
      endAt,
      durationMinutes,
      priceMinor,
      sortOrder: index,
      addOns: addOns.map((a) => ({ addOnId: a.id, priceMinor: a.priceMinor })),
    });
  }
  return lines;
}

type TxClient = Omit<
  TenantScopedClient,
  "$extends" | "$disconnect" | "$connect" | "$transaction" | "$use"
>;

async function insertAppointmentWithServices(
  tx: TxClient,
  organizationId: string,
  params: {
    locationId: string;
    customerId: string;
    notes: string | undefined;
    source: "STAFF_BOOKED" | "WALK_IN";
    createdByUserId: string;
    recurrenceGroupId?: string;
    recurrenceLabel?: string;
  },
  lines: Awaited<ReturnType<typeof buildServiceLines>>,
) {
  const startAt = lines.reduce((min, l) => (l.startAt < min ? l.startAt : min), lines[0]!.startAt);
  const endAt = lines.reduce((max, l) => (l.endAt > max ? l.endAt : max), lines[0]!.endAt);

  try {
    const appointment = await tx.appointment.create({
      data: {
        organizationId,
        locationId: params.locationId,
        customerId: params.customerId,
        notes: params.notes,
        source: params.source,
        createdByUserId: params.createdByUserId,
        recurrenceGroupId: params.recurrenceGroupId,
        recurrenceLabel: params.recurrenceLabel,
        startAt,
        endAt,
        services: {
          create: lines.map((l) => ({
            organizationId,
            serviceId: l.serviceId,
            priceOptionId: l.priceOptionId,
            staffId: l.staffId,
            roomId: l.roomId,
            startAt: l.startAt,
            endAt: l.endAt,
            durationMinutes: l.durationMinutes,
            priceMinor: l.priceMinor,
            sortOrder: l.sortOrder,
            addOns: {
              create: l.addOns.map((a) => ({
                organizationId,
                addOnId: a.addOnId,
                priceMinor: a.priceMinor,
              })),
            },
          })),
        },
      },
      include: APPOINTMENT_INCLUDE,
    });
    return appointment;
  } catch (error) {
    // The EXCLUDE constraints (phase-6-booking-engine.md §1) are the actual concurrency
    // guarantee; this is what turns a raw Postgres exclusion-violation into a clean error.
    if (isExclusionViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "That time is no longer available — a staff member or room is already booked.",
      });
    }
    throw error;
  }
}

export async function createAppointment(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateAppointmentInput,
) {
  const customer = await scopedDb.customer.findFirst({ where: { id: input.customerId } });
  if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });

  const lines = await buildServiceLines(scopedDb, input.services);

  if (!input.recurrence) {
    return scopedDb.$transaction(async (tx) => {
      const appointment = await insertAppointmentWithServices(
        tx,
        organizationId,
        {
          locationId: input.locationId,
          customerId: input.customerId,
          notes: input.notes,
          source: input.source,
          createdByUserId: actorUserId,
        },
        lines,
      );
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "appointment.created",
        entityType: "Appointment",
        entityId: appointment.id,
        after: { customerId: input.customerId, startAt: appointment.startAt },
      });
      return appointment;
    });
  }

  const recurrenceGroupId = uuidv7();
  const recurrenceLabel = `${input.recurrence.frequency === "WEEKLY" ? "Weekly" : input.recurrence.frequency === "BIWEEKLY" ? "Biweekly" : "Monthly"} × ${input.recurrence.count}`;
  const stepDays =
    input.recurrence.frequency === "WEEKLY"
      ? 7
      : input.recurrence.frequency === "BIWEEKLY"
        ? 14
        : 30;

  const appointments = [];
  for (let occurrence = 0; occurrence < input.recurrence.count; occurrence++) {
    const offsetLines = lines.map((l) => ({
      ...l,
      startAt: new Date(l.startAt.getTime() + occurrence * stepDays * 24 * 60 * 60 * 1000),
      endAt: new Date(l.endAt.getTime() + occurrence * stepDays * 24 * 60 * 60 * 1000),
    }));
    const appointment = await scopedDb.$transaction(async (tx) => {
      const created = await insertAppointmentWithServices(
        tx,
        organizationId,
        {
          locationId: input.locationId,
          customerId: input.customerId,
          notes: input.notes,
          source: input.source,
          createdByUserId: actorUserId,
          recurrenceGroupId,
          recurrenceLabel,
        },
        offsetLines,
      );
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "appointment.created",
        entityType: "Appointment",
        entityId: created.id,
        after: { customerId: input.customerId, startAt: created.startAt, recurrenceGroupId },
      });
      return created;
    });
    appointments.push(appointment);
  }
  return appointments;
}

export async function rescheduleAppointment(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: RescheduleAppointmentInput,
) {
  const appointment = await scopedDb.appointment.findFirst({
    where: { id: input.appointmentId },
    include: { services: true },
  });
  if (!appointment) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found." });

  const newStart = new Date(input.newStartAt);
  const deltaMs = newStart.getTime() - appointment.startAt.getTime();

  try {
    return await scopedDb.$transaction(async (tx) => {
      for (const service of appointment.services) {
        await tx.appointmentService.update({
          where: { id: service.id },
          data: {
            startAt: new Date(service.startAt.getTime() + deltaMs),
            endAt: new Date(service.endAt.getTime() + deltaMs),
          },
        });
      }
      const updated = await tx.appointment.update({
        where: { id: input.appointmentId },
        data: {
          startAt: new Date(appointment.startAt.getTime() + deltaMs),
          endAt: new Date(appointment.endAt.getTime() + deltaMs),
        },
        include: APPOINTMENT_INCLUDE,
      });
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "appointment.rescheduled",
        entityType: "Appointment",
        entityId: input.appointmentId,
        before: { startAt: appointment.startAt },
        after: { startAt: updated.startAt },
      });
      return updated;
    });
  } catch (error) {
    if (isExclusionViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "That time is no longer available — a staff member or room is already booked.",
      });
    }
    throw error;
  }
}

async function assertCanCancel(
  scopedDb: TenantScopedClient,
  appointmentId: string,
  actorStaffId: string | null,
  scope: "own" | "any",
) {
  if (scope === "any") return;
  const assigned = await scopedDb.appointmentService.findFirst({
    where: { appointmentId, staffId: actorStaffId ?? "__none__" },
  });
  if (!assigned) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You can only cancel appointments you're assigned to.",
    });
  }
}

export async function cancelAppointment(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  actorStaffId: string | null,
  scope: "own" | "any",
  input: CancelAppointmentInput,
) {
  await assertCanCancel(scopedDb, input.appointmentId, actorStaffId, scope);
  const appointment = await scopedDb.appointment.findFirst({
    where: { id: input.appointmentId },
    include: { services: { select: { serviceId: true } } },
  });
  if (!appointment) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.appointmentService.updateMany({
      where: { appointmentId: input.appointmentId },
      data: { status: "CANCELLED" },
    });
    await tx.appointment.update({
      where: { id: input.appointmentId },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledReason: input.reason,
        cancelledByUserId: actorUserId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "appointment.cancelled",
      entityType: "Appointment",
      entityId: input.appointmentId,
      after: { reason: input.reason },
    });
  });

  const cancelledContext = {
    appointmentId: appointment.id,
    customerId: appointment.customerId,
    locationId: appointment.locationId,
    serviceId: appointment.services[0]?.serviceId,
  };
  await runWorkflows(scopedDb, organizationId, "APPOINTMENT_CANCELLED", cancelledContext);
  await dispatchWebhooks(scopedDb, organizationId, "APPOINTMENT_CANCELLED", cancelledContext);
}

export async function cancelSeries(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CancelSeriesInput,
) {
  const appointments = await scopedDb.appointment.findMany({
    where: {
      recurrenceGroupId: input.recurrenceGroupId,
      status: { notIn: ["CANCELLED", "COMPLETED"] },
    },
  });

  await scopedDb.$transaction(async (tx) => {
    for (const appointment of appointments) {
      await tx.appointmentService.updateMany({
        where: { appointmentId: appointment.id },
        data: { status: "CANCELLED" },
      });
      await tx.appointment.update({
        where: { id: appointment.id },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelledReason: input.reason,
          cancelledByUserId: actorUserId,
        },
      });
    }
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "appointment.series_cancelled",
      entityType: "Appointment",
      entityId: input.recurrenceGroupId,
      after: { count: appointments.length, reason: input.reason },
    });
  });

  for (const appointment of appointments) {
    const context = {
      appointmentId: appointment.id,
      customerId: appointment.customerId,
      locationId: appointment.locationId,
    };
    await runWorkflows(scopedDb, organizationId, "APPOINTMENT_CANCELLED", context);
    await dispatchWebhooks(scopedDb, organizationId, "APPOINTMENT_CANCELLED", context);
  }
  return { count: appointments.length };
}

export async function checkIn(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  appointmentId: string,
) {
  const appointment = await scopedDb.appointment.findFirst({ where: { id: appointmentId } });
  if (!appointment) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found." });

  return scopedDb.$transaction(async (tx) => {
    const updated = await tx.appointment.update({
      where: { id: appointmentId },
      data: { status: "CHECKED_IN", checkedInAt: new Date() },
      include: APPOINTMENT_INCLUDE,
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "appointment.checked_in",
      entityType: "Appointment",
      entityId: appointmentId,
    });
    return updated;
  });
}

export async function checkOut(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  appointmentId: string,
) {
  const appointment = await scopedDb.appointment.findFirst({ where: { id: appointmentId } });
  if (!appointment) throw new TRPCError({ code: "NOT_FOUND", message: "Appointment not found." });

  const updated = await scopedDb.$transaction(async (tx) => {
    const result = await tx.appointment.update({
      where: { id: appointmentId },
      data: { status: "COMPLETED", checkedOutAt: new Date() },
      include: APPOINTMENT_INCLUDE,
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "appointment.checked_out",
      entityType: "Appointment",
      entityId: appointmentId,
    });
    return result;
  });

  const completedContext = {
    appointmentId: updated.id,
    customerId: updated.customerId,
    locationId: updated.locationId,
  };
  await runWorkflows(scopedDb, organizationId, "APPOINTMENT_COMPLETED", completedContext);
  await dispatchWebhooks(scopedDb, organizationId, "APPOINTMENT_COMPLETED", completedContext);
  return updated;
}

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
}

function eachDateInRange(from: string, to: string): string[] {
  const dates: string[] = [];
  for (
    let d = dateOnlyToUTC(from);
    d <= dateOnlyToUTC(to);
    d = new Date(d.getTime() + 24 * 60 * 60 * 1000)
  ) {
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

/** Appointment.startAt/endAt are a min/max aggregate over its services — recompute after moving one. */
async function recomputeAppointmentBounds(tx: TxClient, appointmentId: string) {
  const services = await tx.appointmentService.findMany({ where: { appointmentId } });
  if (services.length === 0) return;
  const startAt = services.reduce(
    (min, s) => (s.startAt < min ? s.startAt : min),
    services[0]!.startAt,
  );
  const endAt = services.reduce((max, s) => (s.endAt > max ? s.endAt : max), services[0]!.endAt);
  await tx.appointment.update({ where: { id: appointmentId }, data: { startAt, endAt } });
}

export async function listRange(scopedDb: TenantScopedClient, input: ListRangeInput) {
  const rangeStart = dateOnlyToUTC(input.from);
  const rangeEnd = new Date(dateOnlyToUTC(input.to).getTime() + 24 * 60 * 60 * 1000);

  return scopedDb.appointment.findMany({
    where: {
      locationId: input.locationId,
      startAt: { gte: rangeStart, lt: rangeEnd },
      ...(input.statuses?.length ? { status: { in: input.statuses } } : {}),
      services: {
        some: {
          ...(input.staffIds?.length ? { staffId: { in: input.staffIds } } : {}),
          ...(input.roomIds?.length ? { roomId: { in: input.roomIds } } : {}),
          ...(input.serviceIds?.length ? { serviceId: { in: input.serviceIds } } : {}),
        },
      },
    },
    include: APPOINTMENT_INCLUDE,
    orderBy: { startAt: "asc" },
  });
}

/** Drag-and-drop: reassign one service's staff/room/time. Duration is preserved. */
export async function moveService(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: MoveServiceInput,
) {
  const current = await scopedDb.appointmentService.findFirst({
    where: { id: input.appointmentServiceId },
  });
  if (!current)
    throw new TRPCError({ code: "NOT_FOUND", message: "Appointment service not found." });

  const startAt = new Date(input.startAt);
  const endAt = new Date(startAt.getTime() + current.durationMinutes * 60 * 1000);

  try {
    return await scopedDb.$transaction(async (tx) => {
      const updated = await tx.appointmentService.update({
        where: { id: input.appointmentServiceId },
        data: {
          staffId: input.staffId ?? current.staffId,
          roomId: input.roomId === undefined ? current.roomId : input.roomId,
          startAt,
          endAt,
        },
      });
      await recomputeAppointmentBounds(tx, current.appointmentId);
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "appointment.service_moved",
        entityType: "AppointmentService",
        entityId: input.appointmentServiceId,
        before: { staffId: current.staffId, roomId: current.roomId, startAt: current.startAt },
        after: { staffId: updated.staffId, roomId: updated.roomId, startAt: updated.startAt },
      });
      return updated;
    });
  } catch (error) {
    if (isExclusionViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "That time is no longer available — a staff member or room is already booked.",
      });
    }
    throw error;
  }
}

/** Resize: change one service's duration by moving its end time. Start/staff/room untouched. */
export async function resizeService(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: ResizeServiceInput,
) {
  const current = await scopedDb.appointmentService.findFirst({
    where: { id: input.appointmentServiceId },
  });
  if (!current)
    throw new TRPCError({ code: "NOT_FOUND", message: "Appointment service not found." });

  const endAt = new Date(input.endAt);
  const durationMinutes = Math.round((endAt.getTime() - current.startAt.getTime()) / 60000);
  if (durationMinutes < 5) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Minimum duration is 5 minutes." });
  }

  try {
    return await scopedDb.$transaction(async (tx) => {
      const updated = await tx.appointmentService.update({
        where: { id: input.appointmentServiceId },
        data: { endAt, durationMinutes },
      });
      await recomputeAppointmentBounds(tx, current.appointmentId);
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "appointment.service_resized",
        entityType: "AppointmentService",
        entityId: input.appointmentServiceId,
        before: { endAt: current.endAt },
        after: { endAt: updated.endAt },
      });
      return updated;
    });
  } catch (error) {
    if (isExclusionViolation(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "That time is no longer available — a staff member or room is already booked.",
      });
    }
    throw error;
  }
}

export async function bulkCancel(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: BulkCancelInput,
) {
  const appointments = await scopedDb.appointment.findMany({
    where: { id: { in: input.appointmentIds }, status: { notIn: ["CANCELLED", "COMPLETED"] } },
  });

  const result = await scopedDb.$transaction(async (tx) => {
    await tx.appointmentService.updateMany({
      where: { appointmentId: { in: input.appointmentIds } },
      data: { status: "CANCELLED" },
    });
    const result = await tx.appointment.updateMany({
      where: { id: { in: input.appointmentIds }, status: { notIn: ["CANCELLED", "COMPLETED"] } },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledReason: input.reason,
        cancelledByUserId: actorUserId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "appointment.bulk_cancelled",
      entityType: "Appointment",
      entityId: input.appointmentIds[0]!,
      after: { appointmentIds: input.appointmentIds, count: result.count, reason: input.reason },
    });
    return { count: result.count };
  });

  for (const appointment of appointments) {
    const context = {
      appointmentId: appointment.id,
      customerId: appointment.customerId,
      locationId: appointment.locationId,
    };
    await runWorkflows(scopedDb, organizationId, "APPOINTMENT_CANCELLED", context);
    await dispatchWebhooks(scopedDb, organizationId, "APPOINTMENT_CANCELLED", context);
  }
  return result;
}

/**
 * Per-day booked-vs-available staff-hours ratio, for the Month view's heatmap tint. The
 * denominator uses recurring StaffWorkingHour only (not one-off Shift overrides) — this is an
 * advisory visualization, not a booking guarantee (the EXCLUDE constraint is what actually
 * prevents overbooking), so a slightly approximate denominator is an acceptable tradeoff for
 * not re-deriving the full shift-override-aware window resolution per staff per day here.
 */
export async function occupancy(scopedDb: TenantScopedClient, input: DateRangeInput) {
  const days = eachDateInRange(input.from, input.to);
  const results = [];
  for (const date of days) {
    const workingHours = await scopedDb.staffWorkingHour.findMany({
      where: { locationId: input.locationId, dayOfWeek: dayOfWeekUTC(date), isOff: false },
    });
    const availableMinutes = workingHours.reduce(
      (sum, w) =>
        sum + (w.startTime && w.endTime ? minutesOf(w.endTime) - minutesOf(w.startTime) : 0),
      0,
    );

    const dayStart = dateOnlyToUTC(date);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const booked = await scopedDb.appointmentService.findMany({
      where: {
        startAt: { gte: dayStart, lt: dayEnd },
        status: { notIn: ["CANCELLED", "NO_SHOW"] },
        appointment: { locationId: input.locationId },
      },
      select: { durationMinutes: true },
    });
    const bookedMinutes = booked.reduce((sum, b) => sum + b.durationMinutes, 0);

    results.push({
      date,
      bookedMinutes,
      availableMinutes,
      ratio: availableMinutes > 0 ? Math.min(1, bookedMinutes / availableMinutes) : 0,
    });
  }
  return results;
}

export async function revenueSummary(scopedDb: TenantScopedClient, input: DateRangeInput) {
  const rangeStart = dateOnlyToUTC(input.from);
  const rangeEnd = new Date(dateOnlyToUTC(input.to).getTime() + 24 * 60 * 60 * 1000);

  const services = await scopedDb.appointmentService.findMany({
    where: {
      startAt: { gte: rangeStart, lt: rangeEnd },
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      appointment: { locationId: input.locationId },
    },
    select: { priceMinor: true, addOns: { select: { priceMinor: true } } },
  });

  const revenueMinor = services.reduce(
    (sum, s) => sum + s.priceMinor + s.addOns.reduce((a, o) => a + o.priceMinor, 0),
    0,
  );
  return { revenueMinor, appointmentServiceCount: services.length };
}
