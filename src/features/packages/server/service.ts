import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreatePackageInput, UpdatePackageInput } from "../schemas";

const PACKAGE_INCLUDE = {
  items: { include: { service: { select: { id: true, name: true, priceMinor: true } } } },
} as const;

export async function listPackages(scopedDb: TenantScopedClient) {
  return scopedDb.package.findMany({ include: PACKAGE_INCLUDE, orderBy: { name: "asc" } });
}

export async function createPackage(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreatePackageInput,
) {
  const existing = await scopedDb.package.findFirst({ where: { name: input.name } });
  if (existing) {
    throw new TRPCError({ code: "CONFLICT", message: "A package with this name already exists." });
  }

  return scopedDb.$transaction(async (tx) => {
    const pkg = await tx.package.create({
      data: {
        organizationId,
        name: input.name,
        description: input.description,
        priceMinor: Math.round(input.price * 100),
        validityDays: input.validityDays,
      },
    });
    await tx.packageItem.createMany({
      data: input.items.map((item) => ({
        organizationId,
        packageId: pkg.id,
        serviceId: item.serviceId,
        quantity: item.quantity,
      })),
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "package.created",
      entityType: "Package",
      entityId: pkg.id,
      after: { name: pkg.name, priceMinor: pkg.priceMinor },
    });
    return pkg;
  });
}

export async function updatePackage(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdatePackageInput,
) {
  const before = await scopedDb.package.findFirst({ where: { id: input.packageId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Package not found." });

  return scopedDb.$transaction(async (tx) => {
    const pkg = await tx.package.update({
      where: { id: input.packageId },
      data: {
        name: input.name,
        description: input.description,
        priceMinor: input.price !== undefined ? Math.round(input.price * 100) : undefined,
        validityDays: input.validityDays,
        status: input.status,
      },
    });
    if (input.items) {
      // Items are one coherent unit — replace atomically, same pattern as Phase 2/3 working
      // hours (phase-4-service-management.md §4.2).
      await tx.packageItem.deleteMany({ where: { packageId: input.packageId } });
      await tx.packageItem.createMany({
        data: input.items.map((item) => ({
          organizationId,
          packageId: input.packageId,
          serviceId: item.serviceId,
          quantity: item.quantity,
        })),
      });
    }
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "package.updated",
      entityType: "Package",
      entityId: pkg.id,
      before: { name: before.name },
      after: { name: pkg.name },
    });
    return pkg;
  });
}

export async function deletePackage(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  packageId: string,
) {
  const pkg = await scopedDb.package.findFirst({ where: { id: packageId } });
  if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "Package not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.package.delete({ where: { id: packageId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "package.deleted",
      entityType: "Package",
      entityId: packageId,
      before: { name: pkg.name },
    });
  });
}
