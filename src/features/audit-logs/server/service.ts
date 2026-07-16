import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { hasFeature } from "@/server/features";
import type { ListAuditLogsInput } from "../schemas";

export async function listAuditLogs(scopedDb: TenantScopedClient, input: ListAuditLogsInput) {
  const rows = await scopedDb.auditLog.findMany({
    where: {
      entityType: input.entityType,
      action: input.action,
    },
    orderBy: { createdAt: "desc" },
    take: input.limit + 1,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
  });

  let nextCursor: string | undefined;
  if (rows.length > input.limit) {
    nextCursor = rows.pop()!.id;
  }

  const actorIds = [...new Set(rows.map((r) => r.actorUserId).filter((id): id is string => !!id))];
  const actors = actorIds.length
    ? await scopedDb.organizationMember
        .findMany({ where: { userId: { in: actorIds } }, include: { user: true } })
        .then((members) => new Map(members.map((m) => [m.userId, m.user.name])))
    : new Map<string, string>();

  return {
    rows: rows.map((r) => ({
      ...r,
      actorName: r.actorUserId ? (actors.get(r.actorUserId) ?? "Unknown") : "System",
    })),
    nextCursor,
  };
}

function toCsvValue(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

export async function exportAuditLogs(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
) {
  if (!(await hasFeature(organizationId, "audit_log_export"))) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Audit log export isn't included in your current plan.",
    });
  }

  const rows = await scopedDb.auditLog.findMany({ orderBy: { createdAt: "desc" } });

  const header = [
    "timestamp",
    "action",
    "entityType",
    "entityId",
    "actorUserId",
    "actorType",
    "ipAddress",
  ];
  const lines = [
    header.join(","),
    ...rows.map((r) =>
      [
        r.createdAt.toISOString(),
        r.action,
        r.entityType,
        r.entityId,
        r.actorUserId,
        r.actorType,
        r.ipAddress,
      ]
        .map(toCsvValue)
        .join(","),
    ),
  ];

  await recordAudit(scopedDb, {
    organizationId,
    actorUserId,
    action: "audit_log_exported",
    entityType: "AuditLog",
    entityId: organizationId,
    metadata: { rowCount: rows.length },
  });

  return { csv: lines.join("\n"), rowCount: rows.length };
}
