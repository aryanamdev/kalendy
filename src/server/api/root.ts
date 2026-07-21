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
import { categoriesRouter } from "@/features/categories/server/router";
import { servicesRouter } from "@/features/services/server/router";
import { addonsRouter } from "@/features/addons/server/router";
import { packagesRouter } from "@/features/packages/server/router";
import { membershipsRouter } from "@/features/memberships/server/router";
import { giftCardsRouter } from "@/features/gift-cards/server/router";
import { customersRouter } from "@/features/customers/server/router";
import { appointmentsRouter } from "@/features/appointments/server/router";
import { waitlistRouter } from "@/features/waitlist/server/router";
import { calendarViewsRouter } from "@/features/calendar/server/router";
import { ordersRouter } from "@/features/orders/server/router";
import { couponsRouter } from "@/features/coupons/server/router";
import { cashDrawerRouter } from "@/features/cash-drawer/server/router";
import { vendorsRouter } from "@/features/vendors/server/router";
import {
  productsRouter,
  productStockRouter,
  stockTransfersRouter,
} from "@/features/inventory/server/router";
import { purchaseOrdersRouter } from "@/features/purchase-orders/server/router";
import { campaignsRouter } from "@/features/campaigns/server/router";
import { analyticsRouter } from "@/features/analytics/server/router";
import { aiRouter } from "@/features/ai/server/router";
import { inboxRouter } from "@/features/inbox/server/router";
import { messageTemplatesRouter } from "@/features/message-templates/server/router";
import { workflowsRouter } from "@/features/automation/server/router";
import { pushRouter } from "@/features/push/server/router";
import { apiKeysRouter } from "@/features/api-keys/server/router";
import { webhooksRouter } from "@/features/webhooks/server/router";

/**
 * Root router — every Phase 1 feature router from docs/phase-1-foundation.md §3, plus Phase 2's
 * business-setup routers from docs/phase-2-business-setup.md §3, Phase 3's staff-management
 * routers from docs/phase-3-staff-management.md §3, Phase 4's service-management routers from
 * docs/phase-4-service-management.md §3, Phase 5's customer-CRM router from
 * docs/phase-5-customer-crm.md §3, and Phase 6's booking-engine routers from
 * docs/phase-6-booking-engine.md §5.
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
  categories: categoriesRouter,
  services: servicesRouter,
  addons: addonsRouter,
  packages: packagesRouter,
  memberships: membershipsRouter,
  giftCards: giftCardsRouter,
  customers: customersRouter,
  appointments: appointmentsRouter,
  waitlist: waitlistRouter,
  calendarViews: calendarViewsRouter,
  orders: ordersRouter,
  coupons: couponsRouter,
  cashDrawer: cashDrawerRouter,
  vendors: vendorsRouter,
  products: productsRouter,
  productStock: productStockRouter,
  stockTransfers: stockTransfersRouter,
  purchaseOrders: purchaseOrdersRouter,
  campaigns: campaignsRouter,
  analytics: analyticsRouter,
  ai: aiRouter,
  inbox: inboxRouter,
  messageTemplates: messageTemplatesRouter,
  workflows: workflowsRouter,
  push: pushRouter,
  apiKeys: apiKeysRouter,
  webhooks: webhooksRouter,
});

export type AppRouter = typeof appRouter;
