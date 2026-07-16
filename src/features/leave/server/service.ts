import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { RequestLeaveInput, ListLeaveInput } from "../schemas";

const LEAVE_INCLUDE = {
  staff: { include: { member: { include: { user: true } } } },
} as const;

/** `restrictToStaffId` is set for a caller who only holds `leave:request` (not `leave:view`) —
 * the same query shape serves both a manager's "all requests" view and a staff member's "my
 * requests" view (phase-3-staff-management.md §4.4). */
export async function listLeaveRequests(
  scopedDb: TenantScopedClient,
  input: ListLeaveInput,
  restrictToStaffId: string | null,
) {
  return scopedDb.leaveRequest.findMany({
    where: {
      staffId: restrictToStaffId ?? input.staffId,
      status: input.status,
    },
    include: LEAVE_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
}

export async function requestLeave(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  staffId: string,
  input: RequestLeaveInput,
) {
  return scopedDb.$transaction(async (tx) => {
    const leaveRequest = await tx.leaveRequest.create({
      data: {
        organizationId,
        staffId,
        type: input.type,
        startDate: new Date(`${input.startDate}T00:00:00.000Z`),
        endDate: new Date(`${input.endDate}T00:00:00.000Z`),
        reason: input.reason,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "leave.requested",
      entityType: "LeaveRequest",
      entityId: leaveRequest.id,
      after: { type: leaveRequest.type, startDate: input.startDate, endDate: input.endDate },
    });
    return leaveRequest;
  });
}

async function setLeaveStatus(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  leaveRequestId: string,
  fromStatuses: readonly string[],
  toStatus: "APPROVED" | "REJECTED" | "CANCELLED",
  action: string,
  markReviewed: boolean,
) {
  const leaveRequest = await scopedDb.leaveRequest.findFirst({ where: { id: leaveRequestId } });
  if (!leaveRequest) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Leave request not found." });
  }
  if (!fromStatuses.includes(leaveRequest.status)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Cannot move a ${leaveRequest.status.toLowerCase()} request to ${toStatus.toLowerCase()}.`,
    });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.leaveRequest.update({
      where: { id: leaveRequestId },
      data: {
        status: toStatus,
        ...(markReviewed ? { reviewedByUserId: actorUserId, reviewedAt: new Date() } : {}),
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action,
      entityType: "LeaveRequest",
      entityId: leaveRequestId,
      before: { status: leaveRequest.status },
      after: { status: toStatus },
    });
  });
}

export async function approveLeave(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  leaveRequestId: string,
) {
  await setLeaveStatus(
    scopedDb,
    organizationId,
    actorUserId,
    leaveRequestId,
    ["PENDING"],
    "APPROVED",
    "leave.approved",
    true,
  );
}

export async function rejectLeave(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  leaveRequestId: string,
) {
  await setLeaveStatus(
    scopedDb,
    organizationId,
    actorUserId,
    leaveRequestId,
    ["PENDING"],
    "REJECTED",
    "leave.rejected",
    true,
  );
}

/** Self-service cancel — the caller may only cancel their own request, checked by the router
 * against the resolved own-`StaffProfile`.id before this is called. */
export async function cancelLeave(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  leaveRequestId: string,
  requesterStaffId: string,
) {
  const leaveRequest = await scopedDb.leaveRequest.findFirst({ where: { id: leaveRequestId } });
  if (!leaveRequest) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Leave request not found." });
  }
  if (leaveRequest.staffId !== requesterStaffId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You can only cancel your own leave requests.",
    });
  }

  await setLeaveStatus(
    scopedDb,
    organizationId,
    actorUserId,
    leaveRequestId,
    ["PENDING", "APPROVED"],
    "CANCELLED",
    "leave.cancelled",
    false,
  );
}
