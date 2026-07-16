import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  listPayRatesSchema,
  setPayRateSchema,
  listCommissionRulesSchema,
  createCommissionRuleSchema,
  updateCommissionRuleSchema,
  commissionRuleIdSchema,
} from "../schemas";

export const payrollRouter = createTRPCRouter({
  listPayRates: permissionProcedure("payroll:view")
    .input(listPayRatesSchema)
    .query(({ input, ctx }) => service.listPayRates(ctx.db, input.staffId)),

  setPayRate: permissionProcedure("payroll:manage")
    .input(setPayRateSchema)
    .mutation(({ input, ctx }) =>
      service.setPayRate(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  listCommissionRules: permissionProcedure("payroll:view")
    .input(listCommissionRulesSchema)
    .query(({ input, ctx }) => service.listCommissionRules(ctx.db, input.staffId)),

  createCommissionRule: permissionProcedure("payroll:manage")
    .input(createCommissionRuleSchema)
    .mutation(({ input, ctx }) =>
      service.createCommissionRule(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  updateCommissionRule: permissionProcedure("payroll:manage")
    .input(updateCommissionRuleSchema)
    .mutation(({ input, ctx }) =>
      service.updateCommissionRule(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  deleteCommissionRule: permissionProcedure("payroll:manage")
    .input(commissionRuleIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteCommissionRule(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.commissionRuleId,
      );
      return { success: true as const };
    }),
});
