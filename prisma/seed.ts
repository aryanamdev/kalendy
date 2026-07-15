import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { PERMISSIONS } from "../src/lib/permissions";
import type { FeatureKey } from "../src/lib/features";

const adapter = new PrismaPg({ connectionString: process.env["DATABASE_URL"] });
const db = new PrismaClient({ adapter });

interface PlanSeed {
  key: string;
  name: string;
  priceMonthlyMinor: number;
  priceYearlyMinor: number;
  entitlements: FeatureKey[];
  limits: { maxStaff: number; maxLocations: number };
  sortOrder: number;
}

const PLANS: PlanSeed[] = [
  {
    key: "starter",
    name: "Starter",
    priceMonthlyMinor: 1900,
    priceYearlyMinor: 19000,
    entitlements: [],
    limits: { maxStaff: 3, maxLocations: 1 },
    sortOrder: 0,
  },
  {
    key: "growth",
    name: "Growth",
    priceMonthlyMinor: 4900,
    priceYearlyMinor: 49000,
    entitlements: ["custom_roles", "audit_log_export"],
    limits: { maxStaff: 15, maxLocations: 3 },
    sortOrder: 1,
  },
  {
    key: "scale",
    name: "Scale",
    priceMonthlyMinor: 9900,
    priceYearlyMinor: 99000,
    entitlements: ["custom_roles", "audit_log_export", "priority_support"],
    limits: { maxStaff: 50, maxLocations: 10 },
    sortOrder: 2,
  },
];

async function seedPermissions() {
  for (const permission of PERMISSIONS) {
    await db.permission.upsert({
      where: { key: permission.key },
      create: permission,
      update: { description: permission.description, category: permission.category },
    });
  }
  console.log(`Seeded ${PERMISSIONS.length} permissions.`);
}

async function seedPlans() {
  for (const plan of PLANS) {
    await db.plan.upsert({
      where: { key: plan.key },
      create: {
        key: plan.key,
        name: plan.name,
        priceMonthlyMinor: plan.priceMonthlyMinor,
        priceYearlyMinor: plan.priceYearlyMinor,
        entitlements: plan.entitlements,
        limits: plan.limits,
        sortOrder: plan.sortOrder,
      },
      update: {
        name: plan.name,
        priceMonthlyMinor: plan.priceMonthlyMinor,
        priceYearlyMinor: plan.priceYearlyMinor,
        entitlements: plan.entitlements,
        limits: plan.limits,
        sortOrder: plan.sortOrder,
      },
    });
  }
  console.log(`Seeded ${PLANS.length} plans.`);
}

async function main() {
  await seedPermissions();
  await seedPlans();
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
