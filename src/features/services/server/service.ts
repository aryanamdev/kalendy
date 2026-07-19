import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type {
  CreateServiceInput,
  UpdateServiceInput,
  AddPriceOptionInput,
  SetSkillRequirementsInput,
  SetEquipmentRequirementsInput,
} from "../schemas";

const SERVICE_INCLUDE = {
  category: true,
  priceOptions: { orderBy: { sortOrder: "asc" as const } },
  skillReqs: { include: { skill: true } },
  equipmentReqs: { include: { equipment: true } },
  addOnLinks: { include: { addOn: true } },
} as const;

export async function listServices(scopedDb: TenantScopedClient) {
  return scopedDb.service.findMany({
    include: SERVICE_INCLUDE,
    orderBy: { name: "asc" },
  });
}

export async function getService(scopedDb: TenantScopedClient, serviceId: string) {
  const svc = await scopedDb.service.findFirst({
    where: { id: serviceId },
    include: SERVICE_INCLUDE,
  });
  if (!svc) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });
  return svc;
}

export async function createService(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateServiceInput,
) {
  if (input.categoryId) {
    const category = await scopedDb.serviceCategory.findFirst({ where: { id: input.categoryId } });
    if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found." });
  }

  return scopedDb.$transaction(async (tx) => {
    const svc = await tx.service.create({
      data: {
        organizationId,
        categoryId: input.categoryId,
        name: input.name,
        description: input.description,
        durationMinutes: input.durationMinutes,
        priceMinor: Math.round(input.price * 100),
        currency: input.currency,
        bufferBeforeMinutes: input.bufferBeforeMinutes,
        bufferAfterMinutes: input.bufferAfterMinutes,
        requiresRoom: input.requiresRoom,
        taxRateId: input.taxRateId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "service.created",
      entityType: "Service",
      entityId: svc.id,
      after: { name: svc.name, priceMinor: svc.priceMinor },
    });
    return svc;
  });
}

export async function updateService(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateServiceInput,
) {
  const before = await scopedDb.service.findFirst({ where: { id: input.serviceId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });

  return scopedDb.$transaction(async (tx) => {
    const svc = await tx.service.update({
      where: { id: input.serviceId },
      data: {
        categoryId: input.categoryId,
        name: input.name,
        description: input.description,
        durationMinutes: input.durationMinutes,
        priceMinor: input.price !== undefined ? Math.round(input.price * 100) : undefined,
        currency: input.currency,
        bufferBeforeMinutes: input.bufferBeforeMinutes,
        bufferAfterMinutes: input.bufferAfterMinutes,
        requiresRoom: input.requiresRoom,
        taxRateId: input.taxRateId,
        status: input.status,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "service.updated",
      entityType: "Service",
      entityId: svc.id,
      before: { name: before.name, priceMinor: before.priceMinor },
      after: { name: svc.name, priceMinor: svc.priceMinor },
    });
    return svc;
  });
}

/** Retires (never deletes) — PackageItem/MembershipPlanBenefit and the requirement join tables
 * all foreign-key to Service.id (phase-4-service-management.md §4.1). */
export async function retireService(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  serviceId: string,
) {
  const svc = await scopedDb.service.findFirst({ where: { id: serviceId } });
  if (!svc) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.service.update({ where: { id: serviceId }, data: { status: "INACTIVE" } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "service.retired",
      entityType: "Service",
      entityId: serviceId,
      before: { name: svc.name },
    });
  });
}

export async function addPriceOption(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddPriceOptionInput,
) {
  const svc = await scopedDb.service.findFirst({ where: { id: input.serviceId } });
  if (!svc) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });

  const existing = await scopedDb.servicePriceOption.findFirst({
    where: { serviceId: input.serviceId, label: input.label },
  });
  if (existing) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "A price option with this label already exists.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    const option = await tx.servicePriceOption.create({
      data: {
        organizationId,
        serviceId: input.serviceId,
        label: input.label,
        durationMinutes: input.durationMinutes,
        priceMinor: Math.round(input.price * 100),
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "price_option.added",
      entityType: "Service",
      entityId: input.serviceId,
      after: { label: option.label, priceMinor: option.priceMinor },
    });
    return option;
  });
}

export async function removePriceOption(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  priceOptionId: string,
) {
  const option = await scopedDb.servicePriceOption.findFirst({ where: { id: priceOptionId } });
  if (!option) throw new TRPCError({ code: "NOT_FOUND", message: "Price option not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.servicePriceOption.delete({ where: { id: priceOptionId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "price_option.removed",
      entityType: "Service",
      entityId: option.serviceId,
      before: { label: option.label },
    });
  });
}

export async function setSkillRequirements(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: SetSkillRequirementsInput,
) {
  const svc = await scopedDb.service.findFirst({ where: { id: input.serviceId } });
  if (!svc) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.serviceSkillRequirement.deleteMany({ where: { serviceId: input.serviceId } });
    if (input.skillIds.length > 0) {
      await tx.serviceSkillRequirement.createMany({
        data: input.skillIds.map((skillId) => ({
          organizationId,
          serviceId: input.serviceId,
          skillId,
        })),
      });
    }
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "service.skill_requirements_set",
      entityType: "Service",
      entityId: input.serviceId,
      after: { skillIds: input.skillIds },
    });
  });
}

export async function setEquipmentRequirements(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: SetEquipmentRequirementsInput,
) {
  const svc = await scopedDb.service.findFirst({ where: { id: input.serviceId } });
  if (!svc) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.serviceEquipmentRequirement.deleteMany({ where: { serviceId: input.serviceId } });
    if (input.equipment.length > 0) {
      await tx.serviceEquipmentRequirement.createMany({
        data: input.equipment.map((e) => ({
          organizationId,
          serviceId: input.serviceId,
          equipmentId: e.equipmentId,
          quantity: e.quantity,
        })),
      });
    }
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "service.equipment_requirements_set",
      entityType: "Service",
      entityId: input.serviceId,
      after: { equipment: input.equipment },
    });
  });
}
