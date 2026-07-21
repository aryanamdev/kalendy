import type { PrismaClient } from "@/generated/prisma/client";

/**
 * Application-layer tenant scoping — the primary enforcement mechanism described in
 * docs/ARCHITECTURE.md §2. Every operation against one of these models is rewritten to include
 * `organizationId`, so a router that forgets a `where` clause fails closed (empty result / not
 * found) instead of leaking another tenant's rows. Postgres RLS (see the init migration) is the
 * independent second layer in case this extension itself has a bug.
 */
const TENANT_SCOPED_MODELS = new Set([
  "role",
  "organizationMember",
  "organizationInvite",
  "subscription",
  "organizationFeatureOverride",
  "auditLog",
  "notification",
  "file",
  "setting",
  "location",
  "workingHour",
  "holiday",
  "room",
  "chair",
  "equipment",
  "taxRate",
  "onlineBookingSetting",
  "staffProfile",
  "skill",
  "staffSkill",
  "staffCertification",
  "staffWorkingHour",
  "shift",
  "leaveRequest",
  "staffPayRate",
  "staffCommissionRule",
  "staffTarget",
  "performanceReview",
  "attendanceRecord",
  "staffDocument",
  "serviceCategory",
  "service",
  "servicePriceOption",
  "serviceAddOn",
  "serviceAddOnLink",
  "package",
  "packageItem",
  "membershipPlan",
  "membershipPlanBenefit",
  "giftCardProduct",
  "serviceSkillRequirement",
  "serviceEquipmentRequirement",
  "customer",
  "customerNote",
  "customerFile",
  "customerAllergy",
  "customerColorFormula",
  "customerConsentForm",
  "customerLoyaltyTransaction",
  "customerWalletTransaction",
  "customerMembership",
  "customerPackage",
  "customerReview",
  "customerCommunication",
  "customerReferral",
  "appointment",
  "appointmentService",
  "appointmentServiceAddOn",
  "waitlistEntry",
  "calendarSavedView",
  "order",
  "orderLineItem",
  "orderDiscount",
  "coupon",
  "orderPayment",
  "giftCard",
  "customerPackageRedemption",
  "cashDrawerSession",
  "vendor",
  "product",
  "productStock",
  "stockMovement",
  "purchaseOrder",
  "purchaseOrderLineItem",
  "stockTransfer",
  "serviceProductConsumption",
  "campaign",
  "campaignRecipient",
  "messageTemplate",
  "workflow",
  "workflowAction",
  "workflowRun",
  "apiKey",
  "webhookEndpoint",
  "webhookDelivery",
]);

const MANY_OPS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "count",
  "aggregate",
  "groupBy",
  "updateMany",
  "deleteMany",
]);

const SINGLE_BY_ID_OPS = new Set(["findUnique", "findUniqueOrThrow", "update", "delete"]);

function assertMatchesOrg(model: string, organizationId: string, candidate: unknown) {
  if (candidate !== undefined && candidate !== organizationId) {
    throw new Error(
      `Tenant scope violation: attempted to write a ${model} row for a different organization.`,
    );
  }
}

export function tenantScopedClient(client: PrismaClient, organizationId: string) {
  return client.$extends({
    name: "tenant-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const modelName = model.charAt(0).toLowerCase() + model.slice(1);
          if (!TENANT_SCOPED_MODELS.has(modelName)) {
            return query(args);
          }

          const a = args as Record<string, unknown>;

          if (operation === "create" || operation === "upsert") {
            const data = (a["create"] ?? a["data"] ?? {}) as Record<string, unknown>;
            assertMatchesOrg(model, organizationId, data["organizationId"]);
            const scopedData = { ...data, organizationId };
            if (operation === "upsert") {
              a["create"] = scopedData;
            } else {
              a["data"] = scopedData;
            }
            return query(a);
          }

          if (operation === "createMany") {
            const rows = (a["data"] ?? []) as Record<string, unknown>[];
            a["data"] = rows.map((row) => {
              assertMatchesOrg(model, organizationId, row["organizationId"]);
              return { ...row, organizationId };
            });
            return query(a);
          }

          if (MANY_OPS.has(operation)) {
            a["where"] = { AND: [a["where"] ?? {}, { organizationId }] };
            return query(a);
          }

          if (SINGLE_BY_ID_OPS.has(operation)) {
            const where = (a["where"] ?? {}) as Record<string, unknown>;
            if (typeof where["id"] !== "string") {
              throw new Error(
                `Tenant-scoped "${operation}" on ${model} requires an "id" field in "where".`,
              );
            }
            // Prisma's *WhereUniqueInput accepts extra non-unique filter fields alongside the
            // unique one, so this both scopes the operation at the app layer and — since it now
            // runs through `query`, i.e. inside the caller's transaction where the RLS session
            // GUC is actually set (ARCHITECTURE.md §2) — gets independently verified by RLS in
            // the same call. `update`/`delete` fail with Prisma's native "not found" error and
            // `findUnique(OrThrow)` resolve to null/throw exactly as they would for a real
            // missing row when the id belongs to a different organization.
            a["where"] = { ...where, organizationId };
            return query(a);
          }

          return query(args);
        },
      },
    },
  });
}

export type TenantScopedClient = ReturnType<typeof tenantScopedClient>;
