import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type {
  SetPayRateInput,
  CreateCommissionRuleInput,
  UpdateCommissionRuleInput,
} from "../schemas";

export async function listPayRates(scopedDb: TenantScopedClient, staffId: string) {
  return scopedDb.staffPayRate.findMany({
    where: { staffId },
    orderBy: { effectiveFrom: "desc" },
  });
}

/** Always inserts — a pay rate is a history, never mutated in place, so "what did this person
 * earn per hour in March" stays answerable after a raise (phase-3-staff-management.md §4.5). */
export async function setPayRate(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: SetPayRateInput,
) {
  const staff = await scopedDb.staffProfile.findFirst({ where: { id: input.staffId } });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });

  return scopedDb.$transaction(async (tx) => {
    const payRate = await tx.staffPayRate.create({
      data: {
        organizationId,
        staffId: input.staffId,
        type: input.type,
        amountMinor: Math.round(input.amount * 100),
        currency: input.currency,
        effectiveFrom: new Date(`${input.effectiveFrom}T00:00:00.000Z`),
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "pay_rate.set",
      entityType: "StaffProfile",
      entityId: input.staffId,
      after: { type: payRate.type, amountMinor: payRate.amountMinor },
    });
    return payRate;
  });
}

export async function listCommissionRules(scopedDb: TenantScopedClient, staffId: string) {
  return scopedDb.staffCommissionRule.findMany({
    where: { staffId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
}

export async function createCommissionRule(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateCommissionRuleInput,
) {
  const staff = await scopedDb.staffProfile.findFirst({ where: { id: input.staffId } });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });

  return scopedDb.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.staffCommissionRule.updateMany({
        where: { staffId: input.staffId, isDefault: true },
        data: { isDefault: false },
      });
    }
    const rule = await tx.staffCommissionRule.create({
      data: {
        organizationId,
        staffId: input.staffId,
        name: input.name,
        rateBps: Math.round(input.ratePercent * 100),
        isDefault: input.isDefault,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "commission_rule.created",
      entityType: "StaffCommissionRule",
      entityId: rule.id,
      after: { name: rule.name, rateBps: rule.rateBps, isDefault: rule.isDefault },
    });
    return rule;
  });
}

export async function updateCommissionRule(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateCommissionRuleInput,
) {
  const before = await scopedDb.staffCommissionRule.findFirst({
    where: { id: input.commissionRuleId },
  });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Commission rule not found." });
  if (before.isDefault && input.isDefault === false) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Set a different rule as default before unsetting this one.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.staffCommissionRule.updateMany({
        where: { staffId: before.staffId, isDefault: true, id: { not: input.commissionRuleId } },
        data: { isDefault: false },
      });
    }
    const rule = await tx.staffCommissionRule.update({
      where: { id: input.commissionRuleId },
      data: {
        name: input.name,
        rateBps: input.ratePercent !== undefined ? Math.round(input.ratePercent * 100) : undefined,
        isDefault: input.isDefault,
        isActive: input.isActive,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "commission_rule.updated",
      entityType: "StaffCommissionRule",
      entityId: rule.id,
      before: { name: before.name, rateBps: before.rateBps },
      after: { name: rule.name, rateBps: rule.rateBps },
    });
    return rule;
  });
}

export async function deleteCommissionRule(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  commissionRuleId: string,
) {
  const rule = await scopedDb.staffCommissionRule.findFirst({ where: { id: commissionRuleId } });
  if (!rule) throw new TRPCError({ code: "NOT_FOUND", message: "Commission rule not found." });
  if (rule.isDefault) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Set a different rule as default before deleting this one.",
    });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.staffCommissionRule.delete({ where: { id: commissionRuleId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "commission_rule.deleted",
      entityType: "StaffCommissionRule",
      entityId: commissionRuleId,
      before: { name: rule.name },
    });
  });
}
