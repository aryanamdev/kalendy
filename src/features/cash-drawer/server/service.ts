import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { OpenDrawerInput, CloseDrawerInput } from "../schemas";

export async function openDrawer(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: OpenDrawerInput,
) {
  const existing = await scopedDb.cashDrawerSession.findFirst({
    where: { locationId: input.locationId, status: "OPEN" },
  });
  if (existing) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "A cash drawer is already open for this location.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    const session = await tx.cashDrawerSession.create({
      data: {
        organizationId,
        locationId: input.locationId,
        openedByUserId: actorUserId,
        openingFloatMinor: Math.round(input.openingFloat * 100),
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "cash_drawer.opened",
      entityType: "CashDrawerSession",
      entityId: session.id,
      after: { openingFloatMinor: session.openingFloatMinor },
    });
    return session;
  });
}

export async function closeDrawer(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CloseDrawerInput,
) {
  const session = await scopedDb.cashDrawerSession.findFirst({
    where: { id: input.sessionId, status: "OPEN" },
  });
  if (!session)
    throw new TRPCError({ code: "NOT_FOUND", message: "Open cash drawer session not found." });

  const cashPayments = await scopedDb.orderPayment.findMany({
    where: { cashDrawerSessionId: session.id, method: "CASH" },
  });
  const netCash = cashPayments.reduce((sum, p) => sum + (p.amountMinor - p.refundedMinor), 0);
  const expectedMinor = session.openingFloatMinor + netCash;
  const closingCountedMinor = Math.round(input.countedAmount * 100);
  const varianceMinor = closingCountedMinor - expectedMinor;

  return scopedDb.$transaction(async (tx) => {
    const updated = await tx.cashDrawerSession.update({
      where: { id: session.id },
      data: {
        status: "CLOSED",
        closedByUserId: actorUserId,
        closingCountedMinor,
        expectedMinor,
        varianceMinor,
        closedAt: new Date(),
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "cash_drawer.closed",
      entityType: "CashDrawerSession",
      entityId: session.id,
      after: { expectedMinor, closingCountedMinor, varianceMinor },
    });
    return updated;
  });
}

export async function currentDrawer(scopedDb: TenantScopedClient, locationId: string) {
  return scopedDb.cashDrawerSession.findFirst({ where: { locationId, status: "OPEN" } });
}

export async function listDrawerSessions(scopedDb: TenantScopedClient, locationId: string) {
  return scopedDb.cashDrawerSession.findMany({
    where: { locationId },
    orderBy: { openedAt: "desc" },
  });
}
