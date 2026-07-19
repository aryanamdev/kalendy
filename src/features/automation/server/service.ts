import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateWorkflowInput } from "../schemas";

const WORKFLOW_INCLUDE = {
  actions: { orderBy: { sortOrder: "asc" as const } },
} as const;

export async function listWorkflows(scopedDb: TenantScopedClient) {
  return scopedDb.workflow.findMany({ include: WORKFLOW_INCLUDE, orderBy: { createdAt: "desc" } });
}

export async function getWorkflow(scopedDb: TenantScopedClient, workflowId: string) {
  const workflow = await scopedDb.workflow.findFirst({
    where: { id: workflowId },
    include: WORKFLOW_INCLUDE,
  });
  if (!workflow) throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found." });
  return workflow;
}

export async function createWorkflow(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateWorkflowInput,
) {
  return scopedDb.$transaction(async (tx) => {
    const workflow = await tx.workflow.create({
      data: {
        organizationId,
        name: input.name,
        triggerType: input.triggerType,
        createdByUserId: actorUserId,
      },
    });
    await tx.workflowAction.createMany({
      data: input.actions.map((action, index) => {
        const { actionType, ...config } = action;
        return { organizationId, workflowId: workflow.id, sortOrder: index, actionType, config };
      }),
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "workflow.created",
      entityType: "Workflow",
      entityId: workflow.id,
      after: { name: workflow.name, triggerType: workflow.triggerType },
    });
    return tx.workflow.findUniqueOrThrow({ where: { id: workflow.id }, include: WORKFLOW_INCLUDE });
  });
}

export async function deleteWorkflow(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  workflowId: string,
) {
  const workflow = await scopedDb.workflow.findFirst({ where: { id: workflowId } });
  if (!workflow) throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.workflow.delete({ where: { id: workflowId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "workflow.deleted",
      entityType: "Workflow",
      entityId: workflowId,
      before: { name: workflow.name },
    });
  });
}

export async function toggleWorkflow(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  workflowId: string,
  isActive: boolean,
) {
  const workflow = await scopedDb.workflow.findFirst({ where: { id: workflowId } });
  if (!workflow) throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found." });

  return scopedDb.$transaction(async (tx) => {
    const updated = await tx.workflow.update({ where: { id: workflowId }, data: { isActive } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: isActive ? "workflow.activated" : "workflow.deactivated",
      entityType: "Workflow",
      entityId: workflowId,
    });
    return updated;
  });
}

export async function listRuns(scopedDb: TenantScopedClient, workflowId: string) {
  return scopedDb.workflowRun.findMany({
    where: { workflowId },
    orderBy: { ranAt: "desc" },
    take: 50,
  });
}
