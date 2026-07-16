import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateTaxRateInput, UpdateTaxRateInput } from "../schemas";

function toBps(ratePercent: number): number {
  return Math.round(ratePercent * 100);
}

export async function listTaxRates(scopedDb: TenantScopedClient) {
  return scopedDb.taxRate.findMany({ orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
}

export async function createTaxRate(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateTaxRateInput,
) {
  return scopedDb.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.taxRate.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
    }
    const taxRate = await tx.taxRate.create({
      data: {
        organizationId,
        name: input.name,
        rateBps: toBps(input.ratePercent),
        isDefault: input.isDefault,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "tax_rate.created",
      entityType: "TaxRate",
      entityId: taxRate.id,
      after: { name: taxRate.name, rateBps: taxRate.rateBps, isDefault: taxRate.isDefault },
    });
    return taxRate;
  });
}

export async function updateTaxRate(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateTaxRateInput,
) {
  const before = await scopedDb.taxRate.findFirst({ where: { id: input.taxRateId } });
  if (!before) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Tax rate not found." });
  }
  if (before.isDefault && input.isDefault === false) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Set a different rate as default before unsetting this one.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.taxRate.updateMany({
        where: { isDefault: true, id: { not: input.taxRateId } },
        data: { isDefault: false },
      });
    }
    const taxRate = await tx.taxRate.update({
      where: { id: input.taxRateId },
      data: {
        name: input.name,
        rateBps: input.ratePercent !== undefined ? toBps(input.ratePercent) : undefined,
        isDefault: input.isDefault,
        isActive: input.isActive,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "tax_rate.updated",
      entityType: "TaxRate",
      entityId: taxRate.id,
      before: { name: before.name, rateBps: before.rateBps, isDefault: before.isDefault },
      after: { name: taxRate.name, rateBps: taxRate.rateBps, isDefault: taxRate.isDefault },
    });
    return taxRate;
  });
}

export async function deleteTaxRate(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  taxRateId: string,
) {
  const taxRate = await scopedDb.taxRate.findFirst({ where: { id: taxRateId } });
  if (!taxRate) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Tax rate not found." });
  }
  if (taxRate.isDefault) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Set a different rate as default before deleting this one.",
    });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.taxRate.delete({ where: { id: taxRateId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "tax_rate.deleted",
      entityType: "TaxRate",
      entityId: taxRateId,
      before: { name: taxRate.name },
    });
  });
}
