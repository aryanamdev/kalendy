import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateCategoryInput, UpdateCategoryInput } from "../schemas";

export async function listCategories(scopedDb: TenantScopedClient) {
  return scopedDb.serviceCategory.findMany({
    include: { _count: { select: { services: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function createCategory(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateCategoryInput,
) {
  const existing = await scopedDb.serviceCategory.findFirst({ where: { name: input.name } });
  if (existing) {
    throw new TRPCError({ code: "CONFLICT", message: "A category with this name already exists." });
  }

  return scopedDb.$transaction(async (tx) => {
    const category = await tx.serviceCategory.create({
      data: {
        organizationId,
        name: input.name,
        description: input.description,
        sortOrder: input.sortOrder,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "category.created",
      entityType: "ServiceCategory",
      entityId: category.id,
      after: { name: category.name },
    });
    return category;
  });
}

export async function updateCategory(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateCategoryInput,
) {
  const before = await scopedDb.serviceCategory.findFirst({ where: { id: input.categoryId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found." });

  return scopedDb.$transaction(async (tx) => {
    const category = await tx.serviceCategory.update({
      where: { id: input.categoryId },
      data: {
        name: input.name,
        description: input.description,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "category.updated",
      entityType: "ServiceCategory",
      entityId: category.id,
      before: { name: before.name },
      after: { name: category.name },
    });
    return category;
  });
}

export async function deleteCategory(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  categoryId: string,
) {
  const category = await scopedDb.serviceCategory.findFirst({
    where: { id: categoryId },
    include: { _count: { select: { services: true } } },
  });
  if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found." });
  if (category._count.services > 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Reassign or retire every service in this category before deleting it.",
    });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.serviceCategory.delete({ where: { id: categoryId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "category.deleted",
      entityType: "ServiceCategory",
      entityId: categoryId,
      before: { name: category.name },
    });
  });
}
