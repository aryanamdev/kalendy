import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { createUploadUrlSchema, confirmUploadSchema, deleteFileSchema } from "../schemas";

export const filesRouter = createTRPCRouter({
  createUploadUrl: permissionProcedure("files:upload")
    .input(createUploadUrlSchema)
    .mutation(async ({ input, ctx }) => {
      return service.createUploadUrl(ctx.db, ctx.organization.id, ctx.user.id, input);
    }),

  confirmUpload: permissionProcedure("files:view")
    .input(confirmUploadSchema)
    .mutation(async ({ input, ctx }) => {
      return service.confirmUpload(ctx.db, input.fileId);
    }),

  delete: permissionProcedure("files:delete")
    .input(deleteFileSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteFile(ctx.db, ctx.organization.id, ctx.user.id, input.fileId);
      return { success: true as const };
    }),
});
