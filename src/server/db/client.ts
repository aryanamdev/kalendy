import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

// APP_DATABASE_URL connects as a non-superuser role — see docs/ARCHITECTURE.md §4. Postgres
// bypasses Row-Level Security for superusers no matter what the policies say, so the app must
// never run queries as the DATABASE_URL owner/migration role.
const databaseUrl = process.env["APP_DATABASE_URL"];
if (!databaseUrl) {
  throw new Error("APP_DATABASE_URL is not set.");
}

const adapter = new PrismaPg({ connectionString: databaseUrl });

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * The unscoped client — used only for platform-admin flows and inside the org-context helpers
 * below. Feature routers should never import this directly; they receive a tenant-scoped client
 * via `ctx.db` from `orgProcedure` (see src/server/api/trpc.ts).
 */
export const db = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env["NODE_ENV"] !== "production") {
  globalForPrisma.prisma = db;
}
