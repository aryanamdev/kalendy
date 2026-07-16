import { v7 as uuidv7 } from "uuid";
import { TRPCError } from "@trpc/server";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { recordAudit } from "@/server/audit";
import { slugify } from "@/lib/slug";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import type { CreateOrganizationInput, UpdateOrganizationInput } from "../schemas";

const TRIAL_DAYS = 14;

async function uniqueSlugFor(name: string): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  let suffix = 2;
  // Small org-creation volume in Phase 1 — a sequential check-then-suffix loop is fine; the
  // unique constraint on Organization.slug is still the actual guarantee against a race.
  while (await db.organization.findUnique({ where: { slug: candidate }, select: { id: true } })) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

export async function createOrganization(
  user: { id: string; emailVerified: Date | null },
  sessionToken: string,
  input: CreateOrganizationInput,
) {
  if (!user.emailVerified) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Verify your email before creating an organization.",
    });
  }

  const slug = await uniqueSlugFor(input.name);
  const permissions = await db.permission.findMany();
  const permissionIdByKey = new Map(permissions.map((p) => [p.key, p.id]));
  const startingPlan = await db.plan.findFirst({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
  });
  if (!startingPlan) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No plan is configured." });
  }

  const now = new Date();
  const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

  // Generated up front (ARCHITECTURE.md §6: UUIDv7 primary keys, generated in application code)
  // so the RLS session GUC (ARCHITECTURE.md §2) can be set before any row for this org exists —
  // Role/OrganizationMember/Subscription are strict tenant-scoped tables with no platform-admin
  // bypass, so there is no other order that satisfies their RLS policies within one transaction.
  const organizationId = uuidv7();

  const organization = await withOrgContext(organizationId, async (scopedDb) => {
    const org = await scopedDb.organization.create({
      data: {
        id: organizationId,
        name: input.name,
        slug,
        timezone: input.timezone,
        defaultCurrency: input.defaultCurrency,
        createdByUserId: user.id,
      },
    });

    const roleByName = new Map<string, string>();
    for (const roleName of SYSTEM_ROLE_NAMES) {
      const role = await scopedDb.role.create({
        data: {
          organizationId: org.id,
          name: roleName,
          isSystem: true,
          isOwnerRole: roleName === "Owner",
        },
      });
      roleByName.set(roleName, role.id);

      const grantedKeys = DEFAULT_ROLE_PERMISSIONS[roleName];
      await scopedDb.rolePermission.createMany({
        data: grantedKeys
          .map((key) => permissionIdByKey.get(key))
          .filter((id): id is string => id !== undefined)
          .map((permissionId) => ({ roleId: role.id, permissionId })),
      });
    }

    await scopedDb.organizationMember.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        roleId: roleByName.get("Owner")!,
        status: "ACTIVE",
      },
    });

    await scopedDb.subscription.create({
      data: {
        organizationId: org.id,
        planId: startingPlan.id,
        status: "TRIALING",
        currentPeriodStart: now,
        currentPeriodEnd: trialEndsAt,
        trialEndsAt,
      },
    });

    await recordAudit(scopedDb, {
      organizationId: org.id,
      actorUserId: user.id,
      action: "organization.created",
      entityType: "Organization",
      entityId: org.id,
      after: { name: org.name, slug: org.slug },
    });

    return org;
  });

  await db.session.update({
    where: { sessionToken },
    data: { activeOrganizationId: organization.id },
  });

  return organization;
}

/**
 * Organization itself is the tenant root, not a tenant-*scoped* model (no `organizationId`
 * column on it — see tenant-scope.ts's `TENANT_SCOPED_MODELS`), so the update itself needs no
 * RLS context; the audit row it produces does (nullable-variant RLS still checks
 * `organizationId = current_org_id` for non-null rows), so the whole thing still runs inside
 * `withOrgContext`. Access control itself is `permissionProcedure`'s `can()` check upstream, not
 * row-level org filtering.
 */
export async function updateOrganization(
  organizationId: string,
  actorUserId: string,
  input: UpdateOrganizationInput,
) {
  const before = await db.organization.findUniqueOrThrow({ where: { id: organizationId } });

  let slug = input.slug ? slugify(input.slug) : undefined;
  if (slug && slug !== before.slug) {
    const taken = await db.organization.findUnique({ where: { slug } });
    if (taken) {
      throw new TRPCError({ code: "CONFLICT", message: "That slug is already taken." });
    }
  } else if (input.slug) {
    slug = undefined; // No-op change; avoid touching updatedAt for an identical slug.
  }

  return withOrgContext(organizationId, async (scopedDb) => {
    const org = await scopedDb.organization.update({
      where: { id: organizationId },
      data: {
        name: input.name,
        slug,
        logoUrl: input.logoUrl,
        timezone: input.timezone,
        defaultCurrency: input.defaultCurrency,
        description: input.description,
        brandColor: input.brandColor,
        coverImageUrl: input.coverImageUrl,
      },
    });
    await recordAudit(scopedDb, {
      organizationId,
      actorUserId,
      action: "organization.updated",
      entityType: "Organization",
      entityId: organizationId,
      before: {
        name: before.name,
        slug: before.slug,
        timezone: before.timezone,
        defaultCurrency: before.defaultCurrency,
      },
      after: {
        name: org.name,
        slug: org.slug,
        timezone: org.timezone,
        defaultCurrency: org.defaultCurrency,
      },
    });
    return org;
  });
}

export async function switchActiveOrganization(
  userId: string,
  sessionToken: string,
  organizationId: string,
) {
  const membership = await withOrgContext(organizationId, (scopedDb) =>
    scopedDb.organizationMember.findFirst({ where: { userId } }),
  );
  if (!membership || membership.status !== "ACTIVE") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Not a member of this organization." });
  }

  await db.session.update({
    where: { sessionToken },
    data: { activeOrganizationId: organizationId },
  });
}

export async function deleteOrganization(organizationId: string, actorUserId: string) {
  const members = await withOrgContext(organizationId, async (scopedDb) => {
    await scopedDb.organization.update({
      where: { id: organizationId },
      data: { status: "PENDING_DELETION", deletedAt: new Date() },
    });
    await recordAudit(scopedDb, {
      organizationId,
      actorUserId,
      action: "organization.deleted",
      entityType: "Organization",
      entityId: organizationId,
    });
    return scopedDb.organizationMember.findMany({
      where: { organizationId },
      select: { userId: true },
    });
  });

  // Every member's active session for this org should stop resolving it — cheapest correct
  // behavior in Phase 1 is to clear it, forcing a re-pick (or the "pending deletion" screen) on
  // their next request rather than leaving them silently operating a deleted tenant.
  await Promise.all(
    members.map((m) =>
      db.session.updateMany({
        where: { userId: m.userId, activeOrganizationId: organizationId },
        data: { activeOrganizationId: null },
      }),
    ),
  );
}
