import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  createStaffSchema,
  updateStaffSchema,
  staffIdSchema,
  assignSkillSchema,
  unassignSkillSchema,
  addCertificationSchema,
  removeCertificationSchema,
  addDocumentSchema,
  removeDocumentSchema,
} from "../schemas";

export const staffRouter = createTRPCRouter({
  list: permissionProcedure("staff:view").query(({ ctx }) => service.listStaff(ctx.db)),

  get: permissionProcedure("staff:view")
    .input(staffIdSchema)
    .query(({ input, ctx }) => service.getStaff(ctx.db, input.staffId)),

  create: permissionProcedure("staff:create")
    .input(createStaffSchema)
    .mutation(({ input, ctx }) =>
      service.createStaff(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("staff:update")
    .input(updateStaffSchema)
    .mutation(({ input, ctx }) =>
      service.updateStaff(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("staff:delete")
    .input(staffIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.terminateStaff(ctx.db, ctx.organization.id, ctx.user.id, input.staffId);
      return { success: true as const };
    }),

  assignSkill: permissionProcedure("staff:update")
    .input(assignSkillSchema)
    .mutation(async ({ input, ctx }) => {
      await service.assignSkill(ctx.db, ctx.organization.id, ctx.user.id, input);
      return { success: true as const };
    }),

  unassignSkill: permissionProcedure("staff:update")
    .input(unassignSkillSchema)
    .mutation(async ({ input, ctx }) => {
      await service.unassignSkill(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.staffId,
        input.skillId,
      );
      return { success: true as const };
    }),

  addCertification: permissionProcedure("staff:update")
    .input(addCertificationSchema)
    .mutation(({ input, ctx }) =>
      service.addCertification(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  removeCertification: permissionProcedure("staff:update")
    .input(removeCertificationSchema)
    .mutation(async ({ input, ctx }) => {
      await service.removeCertification(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.certificationId,
      );
      return { success: true as const };
    }),

  addDocument: permissionProcedure("staff:update")
    .input(addDocumentSchema)
    .mutation(({ input, ctx }) =>
      service.addDocument(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  removeDocument: permissionProcedure("staff:update")
    .input(removeDocumentSchema)
    .mutation(async ({ input, ctx }) => {
      await service.removeDocument(ctx.db, ctx.organization.id, ctx.user.id, input.documentId);
      return { success: true as const };
    }),
});
