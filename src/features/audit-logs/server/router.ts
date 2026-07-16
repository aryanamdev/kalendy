import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { listAuditLogsSchema } from "../schemas";

export const auditLogsRouter = createTRPCRouter({
  list: permissionProcedure("audit_logs:view")
    .input(listAuditLogsSchema)
    .query(({ input, ctx }) => service.listAuditLogs(ctx.db, input)),

  export: permissionProcedure("audit_logs:export").mutation(({ ctx }) =>
    service.exportAuditLogs(ctx.db, ctx.organization.id, ctx.user.id),
  ),
});
