import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreateSkillInput, UpdateSkillInput } from "../schemas";

export async function listSkills(scopedDb: TenantScopedClient) {
  return scopedDb.skill.findMany({
    include: { _count: { select: { staff: true } } },
    orderBy: { name: "asc" },
  });
}

export async function createSkill(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateSkillInput,
) {
  const existing = await scopedDb.skill.findFirst({ where: { name: input.name } });
  if (existing) {
    throw new TRPCError({ code: "CONFLICT", message: "A skill with this name already exists." });
  }

  return scopedDb.$transaction(async (tx) => {
    const skill = await tx.skill.create({
      data: { organizationId, name: input.name, category: input.category },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "skill.created",
      entityType: "Skill",
      entityId: skill.id,
      after: { name: skill.name },
    });
    return skill;
  });
}

export async function updateSkill(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateSkillInput,
) {
  const before = await scopedDb.skill.findFirst({ where: { id: input.skillId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Skill not found." });

  return scopedDb.$transaction(async (tx) => {
    const skill = await tx.skill.update({
      where: { id: input.skillId },
      data: { name: input.name, category: input.category },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "skill.updated",
      entityType: "Skill",
      entityId: skill.id,
      before: { name: before.name },
      after: { name: skill.name },
    });
    return skill;
  });
}

export async function deleteSkill(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  skillId: string,
) {
  const skill = await scopedDb.skill.findFirst({ where: { id: skillId } });
  if (!skill) throw new TRPCError({ code: "NOT_FOUND", message: "Skill not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.skill.delete({ where: { id: skillId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "skill.deleted",
      entityType: "Skill",
      entityId: skillId,
      before: { name: skill.name },
    });
  });
}
