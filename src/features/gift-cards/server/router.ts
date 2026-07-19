import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  createGiftCardProductSchema,
  updateGiftCardProductSchema,
  giftCardProductIdSchema,
  issueGiftCardSchema,
  giftCardCodeSchema,
} from "../schemas";

export const giftCardsRouter = createTRPCRouter({
  list: permissionProcedure("gift_cards:view").query(({ ctx }) =>
    service.listGiftCardProducts(ctx.db),
  ),

  create: permissionProcedure("gift_cards:manage")
    .input(createGiftCardProductSchema)
    .mutation(({ input, ctx }) =>
      service.createGiftCardProduct(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("gift_cards:manage")
    .input(updateGiftCardProductSchema)
    .mutation(({ input, ctx }) =>
      service.updateGiftCardProduct(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("gift_cards:manage")
    .input(giftCardProductIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteGiftCardProduct(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.giftCardProductId,
      );
      return { success: true as const };
    }),

  issue: permissionProcedure("gift_cards:manage")
    .input(issueGiftCardSchema)
    .mutation(({ input, ctx }) =>
      service.issueGiftCard(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  getByCode: permissionProcedure("gift_cards:view")
    .input(giftCardCodeSchema)
    .query(({ input, ctx }) => service.getGiftCardByCode(ctx.db, input.code)),

  listIssued: permissionProcedure("gift_cards:view").query(({ ctx }) =>
    service.listIssuedGiftCards(ctx.db),
  ),
});
