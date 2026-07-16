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
  {
    key: "locations:view",
    category: "Locations",
    description: "View business locations and their hours/holidays.",
  },
  {
    key: "locations:create",
    category: "Locations",
    description: "Add a new business location.",
  },
  {
    key: "locations:update",
    category: "Locations",
    description: "Edit a location's profile, working hours, or holidays.",
  },
  {
    key: "locations:delete",
    category: "Locations",
    description: "Remove a business location.",
  },
  {
    key: "resources:view",
    category: "Resources",
    description: "View rooms, chairs, and equipment.",
  },
  {
    key: "resources:manage",
    category: "Resources",
    description: "Create, edit, or retire rooms, chairs, and equipment.",
  },
  {
    key: "tax:view",
    category: "Tax",
    description: "View configured tax rates.",
  },
  {
    key: "tax:manage",
    category: "Tax",
    description: "Create, edit, or delete tax rates.",
  },
  {
    key: "online_booking:view",
    category: "Online Booking",
    description: "View online booking configuration for a location.",
  },
  {
    key: "online_booking:manage",
    category: "Online Booking",
    description: "Change online booking configuration for a location.",
  },
  { key: "staff:view", category: "Staff", description: "View the staff directory and profiles." },
  {
    key: "staff:create",
    category: "Staff",
    description: "Turn an organization member into a staff profile.",
  },
  {
    key: "staff:update",
    category: "Staff",
    description: "Edit a staff profile, skills, certifications, or documents.",
  },
  {
    key: "staff:delete",
    category: "Staff",
    description: "Terminate a staff profile.",
  },
  { key: "skills:view", category: "Skills", description: "View the organization's skill catalog." },
  {
    key: "skills:manage",
    category: "Skills",
    description: "Create, edit, or delete skills in the catalog.",
  },
  {
    key: "scheduling:view",
    category: "Scheduling",
    description: "View staff working hours and shifts.",
  },
  {
    key: "scheduling:manage",
    category: "Scheduling",
    description: "Edit staff working hours and shifts.",
  },
  {
    key: "leave:view",
    category: "Leave",
    description: "View every staff member's leave requests.",
  },
  {
    key: "leave:request",
    category: "Leave",
    description: "Request time off and view your own requests.",
  },
  { key: "leave:approve", category: "Leave", description: "Approve or reject leave requests." },
  {
    key: "payroll:view",
    category: "Payroll",
    description: "View staff pay rates and commission rules.",
  },
  {
    key: "payroll:manage",
    category: "Payroll",
    description: "Set staff pay rates and commission rules.",
  },
  {
    key: "performance:view",
    category: "Performance",
    description: "View staff targets and performance reviews.",
  },
  {
    key: "performance:manage",
    category: "Performance",
    description: "Set staff targets and add performance reviews.",
  },
  {
    key: "attendance:view",
    category: "Attendance",
    description: "View every staff member's attendance record.",
  },
  {
    key: "attendance:manage",
    category: "Attendance",
    description: "Manually correct or set attendance status for any staff member.",
  },
  {
    key: "attendance:clock_self",
    category: "Attendance",
    description: "Clock yourself in and out.",
  },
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
    "locations:view",
    "locations:create",
    "locations:update",
    "locations:delete",
    "resources:view",
    "resources:manage",
    "tax:view",
    "tax:manage",
    "online_booking:view",
    "online_booking:manage",
    "staff:view",
    "staff:create",
    "staff:update",
    "staff:delete",
    "skills:view",
    "skills:manage",
    "scheduling:view",
    "scheduling:manage",
    "leave:view",
    "leave:request",
    "leave:approve",
    "payroll:view",
    "payroll:manage",
    "performance:view",
    "performance:manage",
    "attendance:view",
    "attendance:manage",
    "attendance:clock_self",
  ],
  Manager: [
    "members:view",
    "members:invite",
    "roles:view",
    "settings:view",
    "files:view",
    "files:upload",
    "files:delete",
    "locations:view",
    "resources:view",
    "resources:manage",
    "online_booking:view",
    "staff:view",
    "skills:view",
    "scheduling:view",
    "scheduling:manage",
    "leave:view",
    "leave:request",
    "leave:approve",
    "performance:view",
    "performance:manage",
    "attendance:view",
    "attendance:manage",
    "attendance:clock_self",
  ],
  Staff: [
    "members:view",
    "files:view",
    "files:upload",
    "locations:view",
    "resources:view",
    "staff:view",
    "skills:view",
    "scheduling:view",
    "leave:request",
    "attendance:clock_self",
  ],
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
