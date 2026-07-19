import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  createServiceSchema,
  updateServiceSchema,
  serviceIdSchema,
  addPriceOptionSchema,
  priceOptionIdSchema,
  setSkillRequirementsSchema,
  setEquipmentRequirementsSchema,
} from "../schemas";

export const servicesRouter = createTRPCRouter({
  list: permissionProcedure("services:view").query(({ ctx }) => service.listServices(ctx.db)),

  get: permissionProcedure("services:view")
    .input(serviceIdSchema)
    .query(({ input, ctx }) => service.getService(ctx.db, input.serviceId)),

  create: permissionProcedure("services:create")
    .input(createServiceSchema)
    .mutation(({ input, ctx }) =>
      service.createService(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("services:update")
    .input(updateServiceSchema)
    .mutation(({ input, ctx }) =>
      service.updateService(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  delete: permissionProcedure("services:delete")
    .input(serviceIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.retireService(ctx.db, ctx.organization.id, ctx.user.id, input.serviceId);
      return { success: true as const };
    }),

  addPriceOption: permissionProcedure("services:update")
    .input(addPriceOptionSchema)
    .mutation(({ input, ctx }) =>
      service.addPriceOption(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  removePriceOption: permissionProcedure("services:update")
    .input(priceOptionIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.removePriceOption(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.priceOptionId,
      );
      return { success: true as const };
    }),

  setSkillRequirements: permissionProcedure("services:update")
    .input(setSkillRequirementsSchema)
    .mutation(async ({ input, ctx }) => {
      await service.setSkillRequirements(ctx.db, ctx.organization.id, ctx.user.id, input);
      return { success: true as const };
    }),

  setEquipmentRequirements: permissionProcedure("services:update")
    .input(setEquipmentRequirementsSchema)
    .mutation(async ({ input, ctx }) => {
      await service.setEquipmentRequirements(ctx.db, ctx.organization.id, ctx.user.id, input);
      return { success: true as const };
    }),
});
