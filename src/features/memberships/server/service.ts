import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateMembershipPlanInput, UpdateMembershipPlanInput } from "../schemas";

const PLAN_INCLUDE = {
  benefits: { include: { service: { select: { id: true, name: true } } } },
} as const;

export async function listMembershipPlans(scopedDb: TenantScopedClient) {
  return scopedDb.membershipPlan.findMany({ include: PLAN_INCLUDE, orderBy: { name: "asc" } });
}

export async function createMembershipPlan(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateMembershipPlanInput,
) {
  const existing = await scopedDb.membershipPlan.findFirst({ where: { name: input.name } });
  if (existing) {
    throw new TRPCError({ code: "CONFLICT", message: "A plan with this name already exists." });
  }

  return scopedDb.$transaction(async (tx) => {
    const plan = await tx.membershipPlan.create({
      data: {
        organizationId,
        name: input.name,
        description: input.description,
        priceMinor: Math.round(input.price * 100),
        billingCycle: input.billingCycle,
        discountBps: Math.round(input.discountPercent * 100),
      },
    });
    if (input.benefits.length > 0) {
      await tx.membershipPlanBenefit.createMany({
        data: input.benefits.map((b) => ({
          organizationId,
          membershipPlanId: plan.id,
          serviceId: b.serviceId,
          creditsPerPeriod: b.creditsPerPeriod,
        })),
      });
    }
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "membership_plan.created",
      entityType: "MembershipPlan",
      entityId: plan.id,
      after: { name: plan.name, priceMinor: plan.priceMinor },
    });
    return plan;
  });
}

export async function updateMembershipPlan(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateMembershipPlanInput,
) {
  const before = await scopedDb.membershipPlan.findFirst({ where: { id: input.membershipPlanId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Membership plan not found." });

  return scopedDb.$transaction(async (tx) => {
    const plan = await tx.membershipPlan.update({
      where: { id: input.membershipPlanId },
      data: {
        name: input.name,
        description: input.description,
        priceMinor: input.price !== undefined ? Math.round(input.price * 100) : undefined,
        billingCycle: input.billingCycle,
        discountBps:
          input.discountPercent !== undefined ? Math.round(input.discountPercent * 100) : undefined,
        status: input.status,
      },
    });
    if (input.benefits) {
      await tx.membershipPlanBenefit.deleteMany({
        where: { membershipPlanId: input.membershipPlanId },
      });
      if (input.benefits.length > 0) {
        await tx.membershipPlanBenefit.createMany({
          data: input.benefits.map((b) => ({
            organizationId,
            membershipPlanId: input.membershipPlanId,
            serviceId: b.serviceId,
            creditsPerPeriod: b.creditsPerPeriod,
          })),
        });
      }
    }
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "membership_plan.updated",
      entityType: "MembershipPlan",
      entityId: plan.id,
      before: { name: before.name },
      after: { name: plan.name },
    });
    return plan;
  });
}

export async function deleteMembershipPlan(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  membershipPlanId: string,
) {
  const plan = await scopedDb.membershipPlan.findFirst({ where: { id: membershipPlanId } });
  if (!plan) throw new TRPCError({ code: "NOT_FOUND", message: "Membership plan not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.membershipPlan.delete({ where: { id: membershipPlanId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "membership_plan.deleted",
      entityType: "MembershipPlan",
      entityId: membershipPlanId,
      before: { name: plan.name },
    });
  });
}
