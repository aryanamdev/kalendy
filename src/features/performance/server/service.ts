import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { SetTargetInput, AddReviewInput } from "../schemas";

export async function listTargets(scopedDb: TenantScopedClient, staffId: string) {
  return scopedDb.staffTarget.findMany({
    where: { staffId },
    orderBy: { periodStart: "desc" },
  });
}

export async function setTarget(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: SetTargetInput,
) {
  const staff = await scopedDb.staffProfile.findFirst({ where: { id: input.staffId } });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });

  const targetValue =
    input.metric === "REVENUE"
      ? Math.round(input.targetValue * 100)
      : Math.round(input.targetValue);

  return scopedDb.$transaction(async (tx) => {
    const target = await tx.staffTarget.create({
      data: {
        organizationId,
        staffId: input.staffId,
        metric: input.metric,
        periodStart: new Date(`${input.periodStart}T00:00:00.000Z`),
        periodEnd: new Date(`${input.periodEnd}T00:00:00.000Z`),
        targetValue,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "target.set",
      entityType: "StaffProfile",
      entityId: input.staffId,
      after: { metric: target.metric, targetValue: target.targetValue },
    });
    return target;
  });
}

export async function deleteTarget(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  targetId: string,
) {
  const target = await scopedDb.staffTarget.findFirst({ where: { id: targetId } });
  if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Target not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.staffTarget.delete({ where: { id: targetId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "target.deleted",
      entityType: "StaffTarget",
      entityId: targetId,
    });
  });
}

export async function listReviews(scopedDb: TenantScopedClient, staffId: string) {
  return scopedDb.performanceReview.findMany({
    where: { staffId },
    orderBy: { periodStart: "desc" },
  });
}

export async function addReview(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddReviewInput,
) {
  const staff = await scopedDb.staffProfile.findFirst({ where: { id: input.staffId } });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });

  return scopedDb.$transaction(async (tx) => {
    const review = await tx.performanceReview.create({
      data: {
        organizationId,
        staffId: input.staffId,
        reviewedByUserId: actorUserId,
        periodStart: new Date(`${input.periodStart}T00:00:00.000Z`),
        periodEnd: new Date(`${input.periodEnd}T00:00:00.000Z`),
        rating: input.rating,
        notes: input.notes,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "review.added",
      entityType: "StaffProfile",
      entityId: input.staffId,
      after: { rating: review.rating },
    });
    return review;
  });
}
