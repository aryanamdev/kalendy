import { TRPCError } from "@trpc/server";
import type { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { runWorkflows } from "@/server/automation/run";
import { dispatchWebhooks } from "@/server/webhooks/dispatch";
import { encryptPii, decryptPii } from "@/lib/crypto";
import type {
  CreateCustomerInput,
  UpdateCustomerInput,
  ListCustomersInput,
  UpdateMedicalInput,
  AddNoteInput,
  AddFileInput,
  AddColorFormulaInput,
  AddConsentFormInput,
  AddReferralInput,
  AddReviewInput,
  AddCommunicationInput,
  AdjustLoyaltyInput,
  AdjustWalletInput,
  AssignMembershipInput,
  AssignPackageInput,
} from "../schemas";

function toDate(isoDate: string | undefined): Date | undefined {
  return isoDate ? new Date(`${isoDate}T00:00:00.000Z`) : undefined;
}

const CUSTOMER_INCLUDE = {
  notes: { orderBy: { createdAt: "desc" as const } },
  files: { include: { file: true }, orderBy: { createdAt: "desc" as const } },
  allergies: true,
  colorFormulas: { orderBy: { createdAt: "desc" as const } },
  consentForms: { include: { file: true }, orderBy: { createdAt: "desc" as const } },
  loyaltyTransactions: { orderBy: { createdAt: "desc" as const } },
  walletTransactions: { orderBy: { createdAt: "desc" as const } },
  memberships: { include: { membershipPlan: true }, orderBy: { startedAt: "desc" as const } },
  packages: { include: { package: true }, orderBy: { purchasedAt: "desc" as const } },
  reviews: { orderBy: { createdAt: "desc" as const } },
  communications: { orderBy: { occurredAt: "desc" as const } },
  referralsMade: { include: { referred: { select: { id: true, name: true } } } },
  referralsReceived: { include: { referrer: { select: { id: true, name: true } } } },
} as const;

// ponytail: no pagination — `take` caps a runaway query for now, add cursor pagination if a
// tenant's customer list genuinely outgrows one page.
export async function listCustomers(scopedDb: TenantScopedClient, input: ListCustomersInput) {
  return scopedDb.customer.findMany({
    where: {
      status: input.status,
      ...(input.search
        ? {
            OR: [
              { name: { contains: input.search, mode: "insensitive" as const } },
              { email: { contains: input.search, mode: "insensitive" as const } },
              { phone: { contains: input.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    },
    orderBy: { name: "asc" },
    take: 100,
  });
}

export async function getCustomer(scopedDb: TenantScopedClient, customerId: string) {
  const customer = await scopedDb.customer.findFirst({
    where: { id: customerId },
    include: CUSTOMER_INCLUDE,
  });
  if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });
  return {
    ...customer,
    medicalNotes: customer.medicalNotes ? decryptPii(customer.medicalNotes) : customer.medicalNotes,
    allergies: customer.allergies.map((a) => ({
      ...a,
      allergen: decryptPii(a.allergen),
      note: a.note ? decryptPii(a.note) : a.note,
    })),
  };
}

export async function createCustomer(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateCustomerInput,
) {
  const customer = await scopedDb.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: { organizationId, ...input, dateOfBirth: toDate(input.dateOfBirth) },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.created",
      entityType: "Customer",
      entityId: customer.id,
      after: { name: customer.name },
    });
    return customer;
  });

  const context = { customerId: customer.id };
  await runWorkflows(scopedDb, organizationId, "CUSTOMER_CREATED", context);
  await dispatchWebhooks(scopedDb, organizationId, "CUSTOMER_CREATED", context);
  return customer;
}

export async function updateCustomer(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateCustomerInput,
) {
  const { customerId, ...data } = input;
  const before = await scopedDb.customer.findFirst({ where: { id: customerId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });

  return scopedDb.$transaction(async (tx) => {
    const customer = await tx.customer.update({
      where: { id: customerId },
      data: {
        ...data,
        dateOfBirth: toDate(data.dateOfBirth),
        preferences: data.preferences as Prisma.InputJsonValue | undefined,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.updated",
      entityType: "Customer",
      entityId: customer.id,
      before: { name: before.name },
      after: { name: customer.name },
    });
    return customer;
  });
}

export async function archiveCustomer(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  customerId: string,
) {
  const customer = await scopedDb.customer.findFirst({ where: { id: customerId } });
  if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.customer.update({ where: { id: customerId }, data: { status: "ARCHIVED" } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.archived",
      entityType: "Customer",
      entityId: customerId,
      before: { name: customer.name },
    });
  });
}

export async function updateMedical(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateMedicalInput,
) {
  const customer = await scopedDb.customer.findFirst({ where: { id: input.customerId } });
  if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: input.customerId },
      data: {
        medicalNotes: input.medicalNotes ? encryptPii(input.medicalNotes) : input.medicalNotes,
      },
    });
    await tx.customerAllergy.deleteMany({ where: { customerId: input.customerId } });
    if (input.allergies.length > 0) {
      await tx.customerAllergy.createMany({
        data: input.allergies.map((a) => ({
          organizationId,
          customerId: input.customerId,
          ...a,
          allergen: encryptPii(a.allergen),
          note: a.note ? encryptPii(a.note) : a.note,
        })),
      });
    }
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.medical_updated",
      entityType: "Customer",
      entityId: input.customerId,
      after: { allergyCount: input.allergies.length },
    });
  });
}

async function assertCustomerExists(scopedDb: TenantScopedClient, customerId: string) {
  const customer = await scopedDb.customer.findFirst({ where: { id: customerId } });
  if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });
  return customer;
}

export async function addNote(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddNoteInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  return scopedDb.$transaction(async (tx) => {
    const note = await tx.customerNote.create({
      data: { organizationId, authorUserId: actorUserId, ...input },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.note_added",
      entityType: "Customer",
      entityId: input.customerId,
    });
    return note;
  });
}

export async function addFile(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddFileInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  return scopedDb.$transaction(async (tx) => {
    const file = await tx.customerFile.create({ data: { organizationId, ...input } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.file_added",
      entityType: "Customer",
      entityId: input.customerId,
    });
    return file;
  });
}

export async function addColorFormula(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddColorFormulaInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  return scopedDb.$transaction(async (tx) => {
    const formula = await tx.customerColorFormula.create({ data: { organizationId, ...input } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.color_formula_added",
      entityType: "Customer",
      entityId: input.customerId,
    });
    return formula;
  });
}

export async function addConsentForm(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddConsentFormInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  return scopedDb.$transaction(async (tx) => {
    const form = await tx.customerConsentForm.create({
      data: { organizationId, ...input, signedAt: toDate(input.signedAt) },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.consent_form_added",
      entityType: "Customer",
      entityId: input.customerId,
    });
    return form;
  });
}

export async function addReferral(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddReferralInput,
) {
  if (input.referrerCustomerId === input.referredCustomerId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "A customer cannot refer themself." });
  }
  await assertCustomerExists(scopedDb, input.referrerCustomerId);
  await assertCustomerExists(scopedDb, input.referredCustomerId);
  return scopedDb.$transaction(async (tx) => {
    const referral = await tx.customerReferral.create({ data: { organizationId, ...input } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.referral_added",
      entityType: "Customer",
      entityId: input.referrerCustomerId,
    });
    return referral;
  });
}

export async function addReview(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddReviewInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  return scopedDb.$transaction(async (tx) => {
    const review = await tx.customerReview.create({ data: { organizationId, ...input } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.review_added",
      entityType: "Customer",
      entityId: input.customerId,
    });
    return review;
  });
}

export async function addCommunication(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddCommunicationInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  return scopedDb.$transaction(async (tx) => {
    const comm = await tx.customerCommunication.create({
      data: { organizationId, createdByUserId: actorUserId, ...input },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.communication_added",
      entityType: "Customer",
      entityId: input.customerId,
    });
    return comm;
  });
}

export async function adjustLoyalty(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AdjustLoyaltyInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  return scopedDb.$transaction(async (tx) => {
    const customer = await tx.customer.update({
      where: { id: input.customerId },
      data: { loyaltyPoints: { increment: input.points } },
    });
    const txn = await tx.customerLoyaltyTransaction.create({
      data: {
        organizationId,
        customerId: input.customerId,
        points: input.points,
        reason: input.reason,
        createdByUserId: actorUserId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.loyalty_adjusted",
      entityType: "Customer",
      entityId: input.customerId,
      after: { points: input.points, balance: customer.loyaltyPoints },
    });
    return txn;
  });
}

export async function adjustWallet(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AdjustWalletInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  const amountMinor = Math.round(input.amount * 100);
  return scopedDb.$transaction(async (tx) => {
    const customer = await tx.customer.update({
      where: { id: input.customerId },
      data: { walletBalanceMinor: { increment: amountMinor } },
    });
    const txn = await tx.customerWalletTransaction.create({
      data: {
        organizationId,
        customerId: input.customerId,
        amountMinor,
        reason: input.reason,
        createdByUserId: actorUserId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.wallet_adjusted",
      entityType: "Customer",
      entityId: input.customerId,
      after: { amountMinor, balanceMinor: customer.walletBalanceMinor },
    });
    return txn;
  });
}

export async function assignMembership(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AssignMembershipInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  const plan = await scopedDb.membershipPlan.findFirst({ where: { id: input.membershipPlanId } });
  if (!plan) throw new TRPCError({ code: "NOT_FOUND", message: "Membership plan not found." });

  return scopedDb.$transaction(async (tx) => {
    const membership = await tx.customerMembership.create({
      data: { organizationId, ...input, endsAt: toDate(input.endsAt) },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.membership_assigned",
      entityType: "Customer",
      entityId: input.customerId,
      after: { membershipPlanId: input.membershipPlanId },
    });
    return membership;
  });
}

export async function cancelMembership(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  customerMembershipId: string,
) {
  const membership = await scopedDb.customerMembership.findFirst({
    where: { id: customerMembershipId },
  });
  if (!membership) throw new TRPCError({ code: "NOT_FOUND", message: "Membership not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.customerMembership.update({
      where: { id: customerMembershipId },
      data: { status: "CANCELLED" },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.membership_cancelled",
      entityType: "Customer",
      entityId: membership.customerId,
    });
  });
}

export async function assignPackage(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AssignPackageInput,
) {
  await assertCustomerExists(scopedDb, input.customerId);
  const pkg = await scopedDb.package.findFirst({ where: { id: input.packageId } });
  if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "Package not found." });

  return scopedDb.$transaction(async (tx) => {
    const customerPackage = await tx.customerPackage.create({
      data: { organizationId, ...input, expiresAt: toDate(input.expiresAt) },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.package_assigned",
      entityType: "Customer",
      entityId: input.customerId,
      after: { packageId: input.packageId },
    });
    return customerPackage;
  });
}

export async function getTimeline(scopedDb: TenantScopedClient, customerId: string) {
  await assertCustomerExists(scopedDb, customerId);

  const [
    notes,
    files,
    colorFormulas,
    consentForms,
    loyalty,
    wallet,
    memberships,
    packages,
    reviews,
    communications,
    appointments,
  ] = await Promise.all([
    scopedDb.customerNote.findMany({ where: { customerId } }),
    scopedDb.customerFile.findMany({ where: { customerId }, include: { file: true } }),
    scopedDb.customerColorFormula.findMany({ where: { customerId } }),
    scopedDb.customerConsentForm.findMany({ where: { customerId } }),
    scopedDb.customerLoyaltyTransaction.findMany({ where: { customerId } }),
    scopedDb.customerWalletTransaction.findMany({ where: { customerId } }),
    scopedDb.customerMembership.findMany({
      where: { customerId },
      include: { membershipPlan: true },
    }),
    scopedDb.customerPackage.findMany({ where: { customerId }, include: { package: true } }),
    scopedDb.customerReview.findMany({ where: { customerId } }),
    scopedDb.customerCommunication.findMany({ where: { customerId } }),
    // Phase 6's Appointment model — resolves the "Timeline" non-goal from
    // phase-5-customer-crm.md §0 the same way every other event source here works.
    scopedDb.appointment.findMany({
      where: { customerId },
      include: { services: { include: { service: { select: { id: true, name: true } } } } },
    }),
  ]);

  const events = [
    ...notes.map((n) => ({ type: "note" as const, at: n.createdAt, data: n })),
    ...files.map((f) => ({ type: "file" as const, at: f.createdAt, data: f })),
    ...colorFormulas.map((c) => ({ type: "color_formula" as const, at: c.createdAt, data: c })),
    ...consentForms.map((c) => ({ type: "consent_form" as const, at: c.createdAt, data: c })),
    ...loyalty.map((l) => ({ type: "loyalty" as const, at: l.createdAt, data: l })),
    ...wallet.map((w) => ({ type: "wallet" as const, at: w.createdAt, data: w })),
    ...memberships.map((m) => ({ type: "membership" as const, at: m.startedAt, data: m })),
    ...packages.map((p) => ({ type: "package" as const, at: p.purchasedAt, data: p })),
    ...reviews.map((r) => ({ type: "review" as const, at: r.createdAt, data: r })),
    ...communications.map((c) => ({ type: "communication" as const, at: c.occurredAt, data: c })),
    ...appointments.map((a) => ({ type: "appointment" as const, at: a.startAt, data: a })),
  ];

  return events.sort((a, b) => b.at.getTime() - a.at.getTime());
}
