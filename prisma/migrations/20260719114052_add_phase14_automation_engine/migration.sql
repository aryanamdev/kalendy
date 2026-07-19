-- CreateEnum
CREATE TYPE "WorkflowTriggerType" AS ENUM ('APPOINTMENT_CANCELLED', 'APPOINTMENT_COMPLETED', 'CUSTOMER_CREATED', 'ORDER_COMPLETED', 'LOW_STOCK');

-- CreateEnum
CREATE TYPE "WorkflowActionType" AS ENUM ('NOTIFY_OWNER', 'SEND_CUSTOMER_MESSAGE', 'ADD_CUSTOMER_TAG', 'NOTIFY_WAITLIST');

-- CreateTable
CREATE TABLE "Workflow" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "triggerType" "WorkflowTriggerType" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Workflow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowAction" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "actionType" "WorkflowActionType" NOT NULL,
    "config" JSONB NOT NULL,

    CONSTRAINT "WorkflowAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowRun" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "triggerContext" JSONB NOT NULL,
    "actionResults" JSONB NOT NULL,
    "ranAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Workflow_organizationId_triggerType_isActive_idx" ON "Workflow"("organizationId", "triggerType", "isActive");

-- CreateIndex
CREATE INDEX "WorkflowAction_workflowId_sortOrder_idx" ON "WorkflowAction"("workflowId", "sortOrder");

-- CreateIndex
CREATE INDEX "WorkflowRun_workflowId_ranAt_idx" ON "WorkflowRun"("workflowId", "ranAt");

-- AddForeignKey
ALTER TABLE "Workflow" ADD CONSTRAINT "Workflow_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Workflow" ADD CONSTRAINT "Workflow_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowAction" ADD CONSTRAINT "WorkflowAction_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowRun" ADD CONSTRAINT "WorkflowRun_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Row-Level Security — same strict, non-nullable tenant_isolation shape as
-- Phase 1-13 (see 20260715190354_init_phase1_foundation/migration.sql).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION appos_tenant_isolation(table_name text) RETURNS void AS $fn$
BEGIN
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
  EXECUTE format(
    'CREATE POLICY tenant_isolation ON %I
       USING ("organizationId" = NULLIF(current_setting(''app.current_org_id'', true), ''''))
       WITH CHECK ("organizationId" = NULLIF(current_setting(''app.current_org_id'', true), ''''))',
    table_name
  );
END;
$fn$ LANGUAGE plpgsql;

SELECT appos_tenant_isolation('Workflow');
SELECT appos_tenant_isolation('WorkflowAction');
SELECT appos_tenant_isolation('WorkflowRun');

DROP FUNCTION appos_tenant_isolation(text);
