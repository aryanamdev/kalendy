import type { Prisma } from "@/generated/prisma/client";
import type { DomainEventName } from "@/server/events/bus";

export interface RecordAuditParams {
  organizationId: string | null;
  actorUserId: string | null;
  actorType?: "USER" | "SYSTEM";
  action: DomainEventName | (string & {});
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Writes one AuditLog row. Always call this with the same transaction/scoped client the mutation
 * itself is running in (`ctx.db` inside an `orgProcedure`, or the `tx` from
 * `withPlatformAdminContext`) — never a fresh connection — so the audit row and the mutation it
 * describes commit or roll back together (ARCHITECTURE.md §7).
 */
export async function recordAudit(
  db: Prisma.TransactionClient,
  params: RecordAuditParams,
): Promise<void> {
  await db.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      actorType: params.actorType ?? "USER",
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      before: (params.before ?? undefined) as Prisma.InputJsonValue | undefined,
      after: (params.after ?? undefined) as Prisma.InputJsonValue | undefined,
      metadata: (params.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ?? null,
    },
  });
}
