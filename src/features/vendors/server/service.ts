import { TRPCError } from "@trpc/server";
import { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateVendorInput, UpdateVendorInput } from "../schemas";

export async function listVendors(scopedDb: TenantScopedClient) {
  return scopedDb.vendor.findMany({ orderBy: { name: "asc" } });
}

export async function createVendor(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateVendorInput,
) {
  const existing = await scopedDb.vendor.findFirst({ where: { name: input.name } });
  if (existing) {
    throw new TRPCError({ code: "CONFLICT", message: "A vendor with this name already exists." });
  }

  return scopedDb.$transaction(async (tx) => {
    const vendor = await tx.vendor.create({
      data: {
        organizationId,
        name: input.name,
        contactName: input.contactName,
        email: input.email || undefined,
        phone: input.phone,
        notes: input.notes,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "vendor.created",
      entityType: "Vendor",
      entityId: vendor.id,
      after: { name: vendor.name },
    });
    return vendor;
  });
}

export async function updateVendor(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateVendorInput,
) {
  const before = await scopedDb.vendor.findFirst({ where: { id: input.vendorId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Vendor not found." });

  return scopedDb.$transaction(async (tx) => {
    const vendor = await tx.vendor.update({
      where: { id: input.vendorId },
      data: {
        name: input.name,
        contactName: input.contactName,
        email: input.email || undefined,
        phone: input.phone,
        notes: input.notes,
        status: input.status,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "vendor.updated",
      entityType: "Vendor",
      entityId: vendor.id,
      before: { name: before.name },
      after: { name: vendor.name },
    });
    return vendor;
  });
}

export async function deleteVendor(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  vendorId: string,
) {
  const vendor = await scopedDb.vendor.findFirst({ where: { id: vendorId } });
  if (!vendor) throw new TRPCError({ code: "NOT_FOUND", message: "Vendor not found." });

  try {
    await scopedDb.$transaction(async (tx) => {
      await tx.vendor.delete({ where: { id: vendorId } });
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "vendor.deleted",
        entityType: "Vendor",
        entityId: vendorId,
        before: { name: vendor.name },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This vendor has purchase orders and can't be deleted. Mark it inactive instead.",
      });
    }
    throw error;
  }
}
