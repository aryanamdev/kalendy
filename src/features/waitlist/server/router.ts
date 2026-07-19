import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  listWaitlistSchema,
  addWaitlistEntrySchema,
  waitlistEntryIdSchema,
  promoteWaitlistEntrySchema,
} from "../schemas";

export const waitlistRouter = createTRPCRouter({
  list: permissionProcedure("waitlist:view")
    .input(listWaitlistSchema)
    .query(({ input, ctx }) => service.listWaitlist(ctx.db, input.locationId)),

  add: permissionProcedure("waitlist:manage")
    .input(addWaitlistEntrySchema)
    .mutation(({ input, ctx }) =>
      service.addWaitlistEntry(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  remove: permissionProcedure("waitlist:manage")
    .input(waitlistEntryIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.removeWaitlistEntry(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.waitlistEntryId,
      );
      return { success: true as const };
    }),

  promote: permissionProcedure(["waitlist:manage", "appointments:create"])
    .input(promoteWaitlistEntrySchema)
    .mutation(({ input, ctx }) =>
      service.promoteWaitlistEntry(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
});
