/**
 * The permission registry — the single source of truth referenced by
 * docs/ARCHITECTURE.md §3 and docs/phase-1-foundation.md §2. Every permission a role can hold
 * is declared here; nothing outside this file invents a permission string. `prisma/seed.ts`
 * syncs these into the `Permission` table; `can()` is the only sanctioned authorization check.
 */

export const PERMISSIONS = [
  {
    key: "organization:update",
    category: "Organization",
    description: "Edit organization profile (name, slug, logo, timezone, currency).",
  },
  {
    key: "organization:delete",
    category: "Organization",
    description: "Soft-delete the organization. Owner only, enforced independent of role edits.",
  },
  {
    key: "members:view",
    category: "Team",
    description: "View the list of organization members and pending invites.",
  },
  {
    key: "members:invite",
    category: "Team",
    description: "Invite a new member to the organization.",
  },
  {
    key: "members:remove",
    category: "Team",
    description: "Remove a member from the organization.",
  },
  {
    key: "members:update_role",
    category: "Team",
    description: "Change which role a member holds.",
  },
  {
    key: "members:transfer_ownership",
    category: "Team",
    description: "Transfer the Owner role to another member. Owner only.",
  },
  { key: "roles:view", category: "Roles", description: "View roles and their permissions." },
  { key: "roles:create", category: "Roles", description: "Create a custom role." },
  {
    key: "roles:update",
    category: "Roles",
    description: "Edit a role's name or permission set.",
  },
  { key: "roles:delete", category: "Roles", description: "Delete a custom role." },
  {
    key: "billing:view",
    category: "Billing",
    description: "View subscription status and invoice history.",
  },
  {
    key: "billing:manage",
    category: "Billing",
    description: "Change plan, payment method, or cancel the subscription. Owner only.",
  },
  {
    key: "audit_logs:view",
    category: "Audit",
    description: "View the organization's audit log.",
  },
  {
    key: "audit_logs:export",
    category: "Audit",
    description: "Export the audit log. Itself an audited action.",
  },
  {
    key: "settings:view",
    category: "Settings",
    description: "View organization settings.",
  },
  {
    key: "settings:update",
    category: "Settings",
    description: "Change organization settings.",
  },
  { key: "files:view", category: "Files", description: "View uploaded files." },
  { key: "files:upload", category: "Files", description: "Upload a new file." },
  { key: "files:delete", category: "Files", description: "Delete an uploaded file." },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const PERMISSION_KEYS: readonly PermissionKey[] = PERMISSIONS.map((p) => p.key);

export type SystemRoleName = "Owner" | "Admin" | "Manager" | "Staff";

export const SYSTEM_ROLE_NAMES: readonly SystemRoleName[] = ["Owner", "Admin", "Manager", "Staff"];

/**
 * The default permission set seeded onto each system role when an organization is created.
 * Owner and organization:delete/billing:manage/members:transfer_ownership are intentionally
 * exclusive to Owner — see docs/phase-1-foundation.md §2 for the full matrix and rationale.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<SystemRoleName, readonly PermissionKey[]> = {
  Owner: PERMISSION_KEYS,
  Admin: [
    "organization:update",
    "members:view",
    "members:invite",
    "members:remove",
    "members:update_role",
    "roles:view",
    "roles:create",
    "roles:update",
    "roles:delete",
    "billing:view",
    "audit_logs:view",
    "audit_logs:export",
    "settings:view",
    "settings:update",
    "files:view",
    "files:upload",
    "files:delete",
  ],
  Manager: [
    "members:view",
    "members:invite",
    "roles:view",
    "settings:view",
    "files:view",
    "files:upload",
    "files:delete",
  ],
  Staff: ["members:view", "files:view", "files:upload"],
};

/** The only sanctioned authorization check — see ARCHITECTURE.md §3. */
export function can(
  granted: Iterable<PermissionKey>,
  required: PermissionKey | readonly PermissionKey[],
): boolean {
  const grantedSet = granted instanceof Set ? granted : new Set(granted);
  const requiredKeys = Array.isArray(required) ? required : [required];
  return requiredKeys.every((key) => grantedSet.has(key));
}
