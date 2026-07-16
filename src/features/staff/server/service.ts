import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type {
  CreateStaffInput,
  UpdateStaffInput,
  AssignSkillInput,
  AddCertificationInput,
  AddDocumentInput,
} from "../schemas";

function toDate(isoDate: string | undefined): Date | undefined {
  return isoDate ? new Date(`${isoDate}T00:00:00.000Z`) : undefined;
}

const STAFF_INCLUDE = {
  member: { include: { user: true, role: true } },
  skills: { include: { skill: true } },
  certifications: true,
} as const;

export async function listStaff(scopedDb: TenantScopedClient) {
  return scopedDb.staffProfile.findMany({
    include: STAFF_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
}

export async function getStaff(scopedDb: TenantScopedClient, staffId: string) {
  const staff = await scopedDb.staffProfile.findFirst({
    where: { id: staffId },
    include: { ...STAFF_INCLUDE, documents: { include: { file: true } } },
  });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });
  return staff;
}

/** Resolves the caller's own StaffProfile from their OrganizationMember — never accepted as
 * client input, so a self-service action (clock in, request leave) can only ever act on the
 * caller's own record (phase-3-staff-management.md §4.7). */
export async function getOwnStaffProfile(scopedDb: TenantScopedClient, memberId: string) {
  const staff = await scopedDb.staffProfile.findFirst({ where: { memberId } });
  if (!staff) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "You don't have a staff profile in this organization.",
    });
  }
  return staff;
}

export async function createStaff(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateStaffInput,
) {
  const member = await scopedDb.organizationMember.findFirst({
    where: { id: input.memberId },
    include: { staffProfile: true },
  });
  if (!member || member.status !== "ACTIVE") {
    throw new TRPCError({ code: "NOT_FOUND", message: "Active member not found." });
  }
  if (member.staffProfile) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This member already has a staff profile.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    const staff = await tx.staffProfile.create({
      data: {
        organizationId,
        memberId: input.memberId,
        jobTitle: input.jobTitle,
        employmentType: input.employmentType,
        hireDate: toDate(input.hireDate),
        bio: input.bio,
        calendarColor: input.calendarColor,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "staff.created",
      entityType: "StaffProfile",
      entityId: staff.id,
      after: { memberId: staff.memberId, jobTitle: staff.jobTitle },
    });
    return staff;
  });
}

export async function updateStaff(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateStaffInput,
) {
  const before = await scopedDb.staffProfile.findFirst({ where: { id: input.staffId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });

  return scopedDb.$transaction(async (tx) => {
    const staff = await tx.staffProfile.update({
      where: { id: input.staffId },
      data: {
        jobTitle: input.jobTitle,
        employmentType: input.employmentType,
        status: input.status,
        hireDate: toDate(input.hireDate),
        bio: input.bio,
        calendarColor: input.calendarColor,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "staff.updated",
      entityType: "StaffProfile",
      entityId: staff.id,
      before: { jobTitle: before.jobTitle, status: before.status },
      after: { jobTitle: staff.jobTitle, status: staff.status },
    });
    return staff;
  });
}

/** Terminates (never hard-deletes) — every other Phase 3 table foreign-keys to StaffProfile.id,
 * and pay/attendance/review history is a record that must survive a termination
 * (phase-3-staff-management.md §4.1). */
export async function terminateStaff(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  staffId: string,
) {
  const staff = await scopedDb.staffProfile.findFirst({ where: { id: staffId } });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.staffProfile.update({
      where: { id: staffId },
      data: { status: "TERMINATED", terminationDate: new Date() },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "staff.terminated",
      entityType: "StaffProfile",
      entityId: staffId,
    });
  });
}

export async function assignSkill(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AssignSkillInput,
) {
  const [staff, skill] = await Promise.all([
    scopedDb.staffProfile.findFirst({ where: { id: input.staffId }, select: { id: true } }),
    scopedDb.skill.findFirst({ where: { id: input.skillId }, select: { id: true } }),
  ]);
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });
  if (!skill) throw new TRPCError({ code: "NOT_FOUND", message: "Skill not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.staffSkill.upsert({
      where: { staffId_skillId: { staffId: input.staffId, skillId: input.skillId } },
      create: {
        organizationId,
        staffId: input.staffId,
        skillId: input.skillId,
        proficiency: input.proficiency,
      },
      update: { proficiency: input.proficiency },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "skill.assigned",
      entityType: "StaffProfile",
      entityId: input.staffId,
      after: { skillId: input.skillId, proficiency: input.proficiency },
    });
  });
}

export async function unassignSkill(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  staffId: string,
  skillId: string,
) {
  await scopedDb.$transaction(async (tx) => {
    await tx.staffSkill.deleteMany({ where: { staffId, skillId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "skill.unassigned",
      entityType: "StaffProfile",
      entityId: staffId,
      before: { skillId },
    });
  });
}

export async function addCertification(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddCertificationInput,
) {
  const staff = await scopedDb.staffProfile.findFirst({ where: { id: input.staffId } });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });

  if (input.fileId) {
    const file = await scopedDb.file.findFirst({ where: { id: input.fileId } });
    if (!file || file.status !== "READY") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Attached file isn't ready." });
    }
  }

  return scopedDb.$transaction(async (tx) => {
    const certification = await tx.staffCertification.create({
      data: {
        organizationId,
        staffId: input.staffId,
        name: input.name,
        issuingBody: input.issuingBody,
        credentialId: input.credentialId,
        issuedAt: toDate(input.issuedAt),
        expiresAt: toDate(input.expiresAt),
        fileId: input.fileId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "certification.added",
      entityType: "StaffCertification",
      entityId: certification.id,
      after: { staffId: input.staffId, name: certification.name },
    });
    return certification;
  });
}

export async function removeCertification(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  certificationId: string,
) {
  const certification = await scopedDb.staffCertification.findFirst({
    where: { id: certificationId },
  });
  if (!certification) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Certification not found." });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.staffCertification.delete({ where: { id: certificationId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "certification.removed",
      entityType: "StaffCertification",
      entityId: certificationId,
      before: { name: certification.name },
    });
  });
}

export async function addDocument(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddDocumentInput,
) {
  const staff = await scopedDb.staffProfile.findFirst({ where: { id: input.staffId } });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });

  const file = await scopedDb.file.findFirst({ where: { id: input.fileId } });
  if (!file || file.status !== "READY") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Attached file isn't ready." });
  }

  return scopedDb.$transaction(async (tx) => {
    const document = await tx.staffDocument.create({
      data: {
        organizationId,
        staffId: input.staffId,
        fileId: input.fileId,
        documentType: input.documentType,
        expiresAt: toDate(input.expiresAt),
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "staff_document.added",
      entityType: "StaffDocument",
      entityId: document.id,
      after: { staffId: input.staffId, documentType: document.documentType },
    });
    return document;
  });
}

export async function removeDocument(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  documentId: string,
) {
  const document = await scopedDb.staffDocument.findFirst({ where: { id: documentId } });
  if (!document) throw new TRPCError({ code: "NOT_FOUND", message: "Document not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.staffDocument.delete({ where: { id: documentId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "staff_document.removed",
      entityType: "StaffDocument",
      entityId: documentId,
      before: { documentType: document.documentType },
    });
  });
}
