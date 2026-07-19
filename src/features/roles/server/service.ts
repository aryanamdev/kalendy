import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { hasFeature } from "@/server/features";
import { OWNER_EXCLUSIVE_PERMISSIONS, type PermissionKey } from "@/lib/permissions";
import type { z } from "zod";
import type { createRoleSchema, updateRoleSchema } from "../schemas";

type CreateRoleInput = z.infer<typeof createRoleSchema>;
type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

/**
 * Actively enforces permissions.ts's OWNER_EXCLUSIVE_PERMISSIONS doc comment — without this, a
 * role holding `roles:create`/`roles:update` (Admin, by default) could grant itself
 * organization:delete/billing:manage/members:transfer_ownership via a role edit, bypassing the
 * Owner-only gate those permissions exist to enforce everywhere else. Pre-launch audit finding,
 * 2026-07-18.
 */
function assertNoOwnerExclusivePermissions(
  permissionKeys: readonly PermissionKey[],
  actorIsOwner: boolean,
) {
  if (actorIsOwner) return;
  const forbidden = permissionKeys.filter((k) => OWNER_EXCLUSIVE_PERMISSIONS.includes(k));
  if (forbidden.length > 0) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `Only the Owner can grant: ${forbidden.join(", ")}.`,
    });
  }
}

export async function listRoles(scopedDb: TenantScopedClient) {
  return scopedDb.role.findMany({
    include: {
      permissions: { include: { permission: true } },
      _count: { select: { members: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function createRole(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  actorIsOwner: boolean,
  input: CreateRoleInput,
) {
  if (!(await hasFeature(organizationId, "custom_roles"))) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Custom roles aren't included in your current plan. Upgrade to create one.",
    });
  }

  assertNoOwnerExclusivePermissions(input.permissionKeys, actorIsOwner);

  const existing = await scopedDb.role.findFirst({ where: { name: input.name } });
  if (existing) {
    throw new TRPCError({ code: "CONFLICT", message: "A role with this name already exists." });
  }

  const created = await scopedDb.$transaction(async (tx) => {
    const role = await tx.role.create({
      data: { organizationId, name: input.name, isSystem: false, isOwnerRole: false },
    });

    if (input.permissionKeys.length > 0) {
      const matched = await tx.permission.findMany({
        where: { key: { in: input.permissionKeys } },
      });
      await tx.rolePermission.createMany({
        data: matched.map((p) => ({ roleId: role.id, permissionId: p.id })),
      });
    }

    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "role.created",
      entityType: "Role",
      entityId: role.id,
      after: { name: role.name, permissionKeys: input.permissionKeys },
    });

    return role;
  });

  return created;
}

export async function updateRole(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  actorIsOwner: boolean,
  input: UpdateRoleInput,
) {
  const role = await scopedDb.role.findFirst({ where: { id: input.roleId } });
  if (!role) throw new TRPCError({ code: "NOT_FOUND", message: "Role not found." });

  if (role.isOwnerRole && (input.name !== undefined || input.permissionKeys !== undefined)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "The Owner role isn't editable.",
    });
  }
  if (role.isSystem && input.name !== undefined) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "System roles cannot be renamed." });
  }
  if (input.permissionKeys) {
    assertNoOwnerExclusivePermissions(input.permissionKeys, actorIsOwner);
  }
  if (input.name) {
    const clash = await scopedDb.role.findFirst({
      where: { name: input.name, id: { not: role.id } },
    });
    if (clash)
      throw new TRPCError({ code: "CONFLICT", message: "A role with this name already exists." });
  }

  await scopedDb.$transaction(async (tx) => {
    if (input.name) {
      await tx.role.update({ where: { id: role.id }, data: { name: input.name } });
    }
    if (input.permissionKeys) {
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      const matched = await tx.permission.findMany({
        where: { key: { in: input.permissionKeys } },
      });
      await tx.rolePermission.createMany({
        data: matched.map((p) => ({ roleId: role.id, permissionId: p.id })),
      });
    }
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "role.updated",
      entityType: "Role",
      entityId: role.id,
      before: { name: role.name },
      after: { name: input.name ?? role.name, permissionKeys: input.permissionKeys },
    });
  });
}

export async function deleteRole(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  roleId: string,
) {
  const role = await scopedDb.role.findFirst({
    where: { id: roleId },
    include: { _count: { select: { members: true, invites: true } } },
  });
  if (!role) throw new TRPCError({ code: "NOT_FOUND", message: "Role not found." });
  if (role.isSystem) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "System roles cannot be deleted." });
  }
  if (role._count.members > 0 || role._count.invites > 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Reassign every member and pending invite off this role before deleting it.",
    });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.role.delete({ where: { id: roleId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "role.deleted",
      entityType: "Role",
      entityId: roleId,
      before: { name: role.name },
    });
  });
}
