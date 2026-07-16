import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { searchMembersSchema } from "../schemas";

export const searchRouter = createTRPCRouter({
  members: permissionProcedure("members:view")
    .input(searchMembersSchema)
    .query(({ input, ctx }) =>
      service.searchMembers(ctx.db, ctx.organization.id, input.query, input.limit),
    ),
});
