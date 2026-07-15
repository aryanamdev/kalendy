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
            const id = where["id"];
            if (typeof id !== "string") {
              throw new Error(
                `Tenant-scoped "${operation}" on ${model} requires an "id" field in "where".`,
              );
            }
            // Verify-then-act: confirm the row belongs to this org before Prisma's own
            // (unscoped, id-only) where clause touches it. RLS backs this up independently.
            const scopedModel = client[modelName as keyof PrismaClient] as unknown as {
              findFirst: (args: unknown) => Promise<{ id: string } | null>;
            };
            const owned = await scopedModel.findFirst({
              where: { id, organizationId },
              select: { id: true },
            });
            if (!owned) {
              throw new Error(`${model} not found.`);
            }
            return query(a);
          }

          return query(args);
        },
      },
    },
  });
}

export type TenantScopedClient = ReturnType<typeof tenantScopedClient>;
