import type { Prisma } from "@/generated/prisma/client";
import type { DomainEventName } from "@/server/events/bus";

/**
 * Hand-rolled minimal shape (not `Pick<PrismaClient, "auditLog">`) — a Prisma Client Extension's
 * generated type (`ctx.db` inside `orgProcedure`, see tenant-scope.ts) has a structurally
 * different generic signature per model method than the base `PrismaClient`, so `Pick<...>`
 * doesn't unify the two. This one loose interface is what both actually have in common.
 */
interface AuditClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see the doc comment above.
  auditLog: { create: (args: { data: any }) => Promise<unknown> };
}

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
export async function recordAudit(db: AuditClient, params: RecordAuditParams): Promise<void> {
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
