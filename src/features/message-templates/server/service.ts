import { TRPCError } from "@trpc/server";
import { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateTemplateInput } from "../schemas";

export async function listTemplates(scopedDb: TenantScopedClient) {
  return scopedDb.messageTemplate.findMany({ orderBy: { name: "asc" } });
}

export async function createTemplate(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateTemplateInput,
) {
  try {
    return await scopedDb.$transaction(async (tx) => {
      const template = await tx.messageTemplate.create({
        data: { organizationId, name: input.name, body: input.body, createdByUserId: actorUserId },
      });
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "message_template.created",
        entityType: "MessageTemplate",
        entityId: template.id,
        after: { name: template.name },
      });
      return template;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "A template with this name already exists.",
      });
    }
    throw error;
  }
}

export async function deleteTemplate(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  templateId: string,
) {
  const template = await scopedDb.messageTemplate.findFirst({ where: { id: templateId } });
  if (!template) throw new TRPCError({ code: "NOT_FOUND", message: "Template not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.messageTemplate.delete({ where: { id: templateId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "message_template.deleted",
      entityType: "MessageTemplate",
      entityId: templateId,
      before: { name: template.name },
    });
  });
}
