import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  openDrawerSchema,
  closeDrawerSchema,
  currentDrawerSchema,
  listDrawerSessionsSchema,
} from "../schemas";

export const cashDrawerRouter = createTRPCRouter({
  open: permissionProcedure("cash_drawer:manage")
    .input(openDrawerSchema)
    .mutation(({ input, ctx }) =>
      service.openDrawer(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  close: permissionProcedure("cash_drawer:manage")
    .input(closeDrawerSchema)
    .mutation(({ input, ctx }) =>
      service.closeDrawer(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  current: permissionProcedure("cash_drawer:view")
    .input(currentDrawerSchema)
    .query(({ input, ctx }) => service.currentDrawer(ctx.db, input.locationId)),

  listSessions: permissionProcedure("cash_drawer:view")
    .input(listDrawerSessionsSchema)
    .query(({ input, ctx }) => service.listDrawerSessions(ctx.db, input.locationId)),
});
