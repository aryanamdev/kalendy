import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  createCustomerSchema,
  updateCustomerSchema,
  customerIdSchema,
  listCustomersSchema,
  updateMedicalSchema,
  addNoteSchema,
  addFileSchema,
  addColorFormulaSchema,
  addConsentFormSchema,
  addReferralSchema,
  addReviewSchema,
  addCommunicationSchema,
  adjustLoyaltySchema,
  adjustWalletSchema,
  assignMembershipSchema,
  customerMembershipIdSchema,
  assignPackageSchema,
} from "../schemas";

export const customersRouter = createTRPCRouter({
  list: permissionProcedure("customers:view")
    .input(listCustomersSchema)
    .query(({ input, ctx }) => service.listCustomers(ctx.db, input)),

  get: permissionProcedure("customers:view")
    .input(customerIdSchema)
    .query(({ input, ctx }) => service.getCustomer(ctx.db, input.customerId)),

  timeline: permissionProcedure("customers:view")
    .input(customerIdSchema)
    .query(({ input, ctx }) => service.getTimeline(ctx.db, input.customerId)),

  create: permissionProcedure("customers:create")
    .input(createCustomerSchema)
    .mutation(({ input, ctx }) =>
      service.createCustomer(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  update: permissionProcedure("customers:update")
    .input(updateCustomerSchema)
    .mutation(({ input, ctx }) =>
      service.updateCustomer(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  archive: permissionProcedure("customers:delete")
    .input(customerIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.archiveCustomer(ctx.db, ctx.organization.id, ctx.user.id, input.customerId);
      return { success: true as const };
    }),

  updateMedical: permissionProcedure("customer_medical:manage")
    .input(updateMedicalSchema)
    .mutation(async ({ input, ctx }) => {
      await service.updateMedical(ctx.db, ctx.organization.id, ctx.user.id, input);
      return { success: true as const };
    }),

  addNote: permissionProcedure("customer_records:manage")
    .input(addNoteSchema)
    .mutation(({ input, ctx }) => service.addNote(ctx.db, ctx.organization.id, ctx.user.id, input)),

  addFile: permissionProcedure("customer_records:manage")
    .input(addFileSchema)
    .mutation(({ input, ctx }) => service.addFile(ctx.db, ctx.organization.id, ctx.user.id, input)),

  addColorFormula: permissionProcedure("customer_records:manage")
    .input(addColorFormulaSchema)
    .mutation(({ input, ctx }) =>
      service.addColorFormula(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  addConsentForm: permissionProcedure("customer_records:manage")
    .input(addConsentFormSchema)
    .mutation(({ input, ctx }) =>
      service.addConsentForm(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  addReferral: permissionProcedure("customer_records:manage")
    .input(addReferralSchema)
    .mutation(({ input, ctx }) =>
      service.addReferral(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  addReview: permissionProcedure("customer_records:manage")
    .input(addReviewSchema)
    .mutation(({ input, ctx }) =>
      service.addReview(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  addCommunication: permissionProcedure("customer_records:manage")
    .input(addCommunicationSchema)
    .mutation(({ input, ctx }) =>
      service.addCommunication(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  adjustLoyalty: permissionProcedure("customer_loyalty:manage")
    .input(adjustLoyaltySchema)
    .mutation(({ input, ctx }) =>
      service.adjustLoyalty(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  adjustWallet: permissionProcedure("customer_wallet:manage")
    .input(adjustWalletSchema)
    .mutation(({ input, ctx }) =>
      service.adjustWallet(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  assignMembership: permissionProcedure("customer_memberships:manage")
    .input(assignMembershipSchema)
    .mutation(({ input, ctx }) =>
      service.assignMembership(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),

  cancelMembership: permissionProcedure("customer_memberships:manage")
    .input(customerMembershipIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.cancelMembership(
        ctx.db,
        ctx.organization.id,
        ctx.user.id,
        input.customerMembershipId,
      );
      return { success: true as const };
    }),

  assignPackage: permissionProcedure("customer_memberships:manage")
    .input(assignPackageSchema)
    .mutation(({ input, ctx }) =>
      service.assignPackage(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
});
