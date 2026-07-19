import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  listInboxSchema,
  sendMessageSchema,
  communicationIdSchema,
  assignThreadSchema,
} from "../schemas";

export const inboxRouter = createTRPCRouter({
  list: permissionProcedure("inbox:view")
    .input(listInboxSchema)
    .query(({ input, ctx }) => service.listInbox(ctx.db, input)),

  send: permissionProcedure("inbox:manage")
    .input(sendMessageSchema)
    .mutation(({ input, ctx }) =>
      service.sendMessage(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  assign: permissionProcedure("inbox:manage")
    .input(assignThreadSchema)
    .mutation(({ input, ctx }) =>
      service.assignThread(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  markRead: permissionProcedure("inbox:manage")
    .input(communicationIdSchema)
    .mutation(({ input, ctx }) => service.markRead(ctx.db, input.communicationId)),
});
