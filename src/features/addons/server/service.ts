import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateAddOnInput, UpdateAddOnInput } from "../schemas";

export async function listAddOns(scopedDb: TenantScopedClient) {
  return scopedDb.serviceAddOn.findMany({
    include: { serviceLinks: { include: { service: { select: { id: true, name: true } } } } },
    orderBy: { name: "asc" },
  });
}

export async function createAddOn(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateAddOnInput,
) {
  const existing = await scopedDb.serviceAddOn.findFirst({ where: { name: input.name } });
  if (existing) {
    throw new TRPCError({ code: "CONFLICT", message: "An add-on with this name already exists." });
  }

  return scopedDb.$transaction(async (tx) => {
    const addOn = await tx.serviceAddOn.create({
      data: {
        organizationId,
        name: input.name,
        description: input.description,
        priceMinor: Math.round(input.price * 100),
        durationMinutes: input.durationMinutes,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "addon.created",
      entityType: "ServiceAddOn",
      entityId: addOn.id,
      after: { name: addOn.name },
    });
    return addOn;
  });
}

export async function updateAddOn(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateAddOnInput,
) {
  const before = await scopedDb.serviceAddOn.findFirst({ where: { id: input.addOnId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Add-on not found." });

  return scopedDb.$transaction(async (tx) => {
    const addOn = await tx.serviceAddOn.update({
      where: { id: input.addOnId },
      data: {
        name: input.name,
        description: input.description,
        priceMinor: input.price !== undefined ? Math.round(input.price * 100) : undefined,
        durationMinutes: input.durationMinutes,
        status: input.status,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "addon.updated",
      entityType: "ServiceAddOn",
      entityId: addOn.id,
      before: { name: before.name },
      after: { name: addOn.name },
    });
    return addOn;
  });
}

export async function deleteAddOn(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  addOnId: string,
) {
  const addOn = await scopedDb.serviceAddOn.findFirst({ where: { id: addOnId } });
  if (!addOn) throw new TRPCError({ code: "NOT_FOUND", message: "Add-on not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.serviceAddOn.delete({ where: { id: addOnId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "addon.deleted",
      entityType: "ServiceAddOn",
      entityId: addOnId,
      before: { name: addOn.name },
    });
  });
}

export async function linkToService(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  serviceId: string,
  addOnId: string,
) {
  const [svc, addOn] = await Promise.all([
    scopedDb.service.findFirst({ where: { id: serviceId }, select: { id: true } }),
    scopedDb.serviceAddOn.findFirst({ where: { id: addOnId }, select: { id: true } }),
  ]);
  if (!svc) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found." });
  if (!addOn) throw new TRPCError({ code: "NOT_FOUND", message: "Add-on not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.serviceAddOnLink.upsert({
      where: { serviceId_addOnId: { serviceId, addOnId } },
      create: { organizationId, serviceId, addOnId },
      update: {},
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "addon.linked",
      entityType: "Service",
      entityId: serviceId,
      after: { addOnId },
    });
  });
}

export async function unlinkFromService(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  serviceId: string,
  addOnId: string,
) {
  await scopedDb.$transaction(async (tx) => {
    await tx.serviceAddOnLink.deleteMany({ where: { serviceId, addOnId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "addon.unlinked",
      entityType: "Service",
      entityId: serviceId,
      before: { addOnId },
    });
  });
}
