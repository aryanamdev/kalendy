import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";
import * as service from "./service";
import { subscribePushSchema, unsubscribePushSchema } from "../schemas";

export const pushRouter = createTRPCRouter({
  publicKey: protectedProcedure.query(() => ({ publicKey: service.getPublicKey() })),

  subscribe: protectedProcedure.input(subscribePushSchema).mutation(async ({ input, ctx }) => {
    await service.subscribe(ctx.user.id, input);
    return { success: true as const };
  }),

  unsubscribe: protectedProcedure.input(unsubscribePushSchema).mutation(async ({ input, ctx }) => {
    await service.unsubscribe(ctx.user.id, input);
    return { success: true as const };
  }),
});
