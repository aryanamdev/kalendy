import { createTRPCRouter, publicProcedure } from "@/server/api/trpc";
import { authRouter } from "@/features/auth/server/router";
import { organizationsRouter } from "@/features/organizations/server/router";
import { membersRouter } from "@/features/members/server/router";
import { rolesRouter } from "@/features/roles/server/router";
import { billingRouter } from "@/features/billing/server/router";
import { featuresRouter } from "@/features/feature-flags/server/router";
import { auditLogsRouter } from "@/features/audit-logs/server/router";
import { notificationsRouter } from "@/features/notifications/server/router";
import { filesRouter } from "@/features/files/server/router";
import { searchRouter } from "@/features/search/server/router";
import { settingsRouter } from "@/features/settings/server/router";
import { locationsRouter } from "@/features/locations/server/router";
import { resourcesRouter } from "@/features/resources/server/router";
import { taxRouter } from "@/features/tax/server/router";
import { onlineBookingRouter } from "@/features/online-booking/server/router";
import { staffRouter } from "@/features/staff/server/router";
import { skillsRouter } from "@/features/skills/server/router";
import { schedulingRouter } from "@/features/scheduling/server/router";
import { leaveRouter } from "@/features/leave/server/router";
import { payrollRouter } from "@/features/payroll/server/router";
import { performanceRouter } from "@/features/performance/server/router";
import { attendanceRouter } from "@/features/attendance/server/router";

/**
 * Root router — every Phase 1 feature router from docs/phase-1-foundation.md §3, plus Phase 2's
 * business-setup routers from docs/phase-2-business-setup.md §3 and Phase 3's staff-management
 * routers from docs/phase-3-staff-management.md §3.
 */
export const appRouter = createTRPCRouter({
  system: createTRPCRouter({
    health: publicProcedure.query(() => ({
      status: "ok" as const,
      time: new Date().toISOString(),
    })),
  }),
  auth: authRouter,
  organizations: organizationsRouter,
  members: membersRouter,
  roles: rolesRouter,
  billing: billingRouter,
  features: featuresRouter,
  auditLogs: auditLogsRouter,
  notifications: notificationsRouter,
  files: filesRouter,
  search: searchRouter,
  settings: settingsRouter,
  locations: locationsRouter,
  resources: resourcesRouter,
  tax: taxRouter,
  onlineBooking: onlineBookingRouter,
  staff: staffRouter,
  skills: skillsRouter,
  scheduling: schedulingRouter,
  leave: leaveRouter,
  payroll: payrollRouter,
  performance: performanceRouter,
  attendance: attendanceRouter,
});

export type AppRouter = typeof appRouter;
