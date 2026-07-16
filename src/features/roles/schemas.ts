import { z } from "zod";
import { PERMISSION_KEYS, type PermissionKey } from "@/lib/permissions";

const permissionKeySchema = z
  .string()
  .refine(
    (v): v is PermissionKey => (PERMISSION_KEYS as readonly string[]).includes(v),
    "Unknown permission.",
  );

export const createRoleSchema = z.object({
  name: z.string().trim().min(1, "Role name is required.").max(50),
  permissionKeys: z.array(permissionKeySchema).default([]),
});

export const updateRoleSchema = z.object({
  roleId: z.uuid(),
  name: z.string().trim().min(1).max(50).optional(),
  permissionKeys: z.array(permissionKeySchema).optional(),
});

export const deleteRoleSchema = z.object({
  roleId: z.uuid(),
});
