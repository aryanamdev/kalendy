import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { CreatePurchaseOrderInput, ReceivePurchaseOrderInput } from "../schemas";

const PO_INCLUDE = {
  vendor: { select: { id: true, name: true } },
  lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
} as const;

export async function listPurchaseOrders(scopedDb: TenantScopedClient, locationId?: string) {
  return scopedDb.purchaseOrder.findMany({
    where: locationId ? { locationId } : {},
    include: PO_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
}

export async function getPurchaseOrder(scopedDb: TenantScopedClient, purchaseOrderId: string) {
  const po = await scopedDb.purchaseOrder.findFirst({
    where: { id: purchaseOrderId },
    include: PO_INCLUDE,
  });
  if (!po) throw new TRPCError({ code: "NOT_FOUND", message: "Purchase order not found." });
  return po;
}

export async function createPurchaseOrder(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreatePurchaseOrderInput,
) {
  return scopedDb.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.create({
      data: {
        organizationId,
        locationId: input.locationId,
        vendorId: input.vendorId,
        createdByUserId: actorUserId,
      },
    });
    await tx.purchaseOrderLineItem.createMany({
      data: input.lines.map((line) => ({
        organizationId,
        purchaseOrderId: po.id,
        productId: line.productId,
        quantityOrdered: line.quantityOrdered,
        unitCostMinor: Math.round(line.unitCost * 100),
      })),
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "purchase_order.created",
      entityType: "PurchaseOrder",
      entityId: po.id,
      after: { vendorId: input.vendorId, lineCount: input.lines.length },
    });
    return tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, include: PO_INCLUDE });
  });
}

export async function markOrdered(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  purchaseOrderId: string,
) {
  const po = await scopedDb.purchaseOrder.findFirst({ where: { id: purchaseOrderId } });
  if (!po) throw new TRPCError({ code: "NOT_FOUND", message: "Purchase order not found." });
  if (po.status !== "DRAFT") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Only a draft purchase order can be marked as ordered.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    const updated = await tx.purchaseOrder.update({
      where: { id: purchaseOrderId },
      data: { status: "ORDERED", orderedAt: new Date() },
      include: PO_INCLUDE,
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "purchase_order.ordered",
      entityType: "PurchaseOrder",
      entityId: purchaseOrderId,
    });
    return updated;
  });
}

export async function cancelPurchaseOrder(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  purchaseOrderId: string,
) {
  const po = await scopedDb.purchaseOrder.findFirst({ where: { id: purchaseOrderId } });
  if (!po) throw new TRPCError({ code: "NOT_FOUND", message: "Purchase order not found." });
  if (po.status === "RECEIVED") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "A fully received purchase order can't be cancelled.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    const updated = await tx.purchaseOrder.update({
      where: { id: purchaseOrderId },
      data: { status: "CANCELLED" },
      include: PO_INCLUDE,
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "purchase_order.cancelled",
      entityType: "PurchaseOrder",
      entityId: purchaseOrderId,
    });
    return updated;
  });
}

export async function receivePurchaseOrder(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: ReceivePurchaseOrderInput,
) {
  const po = await scopedDb.purchaseOrder.findFirst({
    where: { id: input.purchaseOrderId },
    include: { lines: true },
  });
  if (!po) throw new TRPCError({ code: "NOT_FOUND", message: "Purchase order not found." });
  if (po.status === "CANCELLED" || po.status === "RECEIVED") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This purchase order can't receive more stock.",
    });
  }

  const lineById = new Map(po.lines.map((l) => [l.id, l]));
  for (const receipt of input.lines) {
    const line = lineById.get(receipt.lineId);
    if (!line)
      throw new TRPCError({ code: "NOT_FOUND", message: "Purchase order line not found." });
    if (line.quantityReceived + receipt.quantityReceived > line.quantityOrdered) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Can't receive more than ordered for ${line.productId}.`,
      });
    }
  }

  return scopedDb.$transaction(async (tx) => {
    for (const receipt of input.lines) {
      if (receipt.quantityReceived === 0) continue;
      const line = lineById.get(receipt.lineId)!;

      await tx.purchaseOrderLineItem.update({
        where: { id: receipt.lineId },
        data: { quantityReceived: { increment: receipt.quantityReceived } },
      });
      await tx.productStock.upsert({
        where: { productId_locationId: { productId: line.productId, locationId: po.locationId } },
        create: {
          organizationId,
          productId: line.productId,
          locationId: po.locationId,
          quantityOnHand: receipt.quantityReceived,
        },
        update: { quantityOnHand: { increment: receipt.quantityReceived } },
      });
      await tx.stockMovement.create({
        data: {
          organizationId,
          productId: line.productId,
          locationId: po.locationId,
          kind: "RECEIVED",
          quantityDelta: receipt.quantityReceived,
          expiresAt: receipt.expiresAt ? new Date(receipt.expiresAt) : undefined,
          purchaseOrderId: po.id,
          createdByUserId: actorUserId,
        },
      });
    }

    const refreshedLines = await tx.purchaseOrderLineItem.findMany({
      where: { purchaseOrderId: po.id },
    });
    const fullyReceived = refreshedLines.every((l) => l.quantityReceived >= l.quantityOrdered);
    const updated = await tx.purchaseOrder.update({
      where: { id: po.id },
      data: fullyReceived
        ? { status: "RECEIVED", receivedAt: new Date() }
        : {
            status: po.status === "DRAFT" ? "ORDERED" : po.status,
            orderedAt: po.orderedAt ?? new Date(),
          },
      include: PO_INCLUDE,
    });

    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "purchase_order.received",
      entityType: "PurchaseOrder",
      entityId: po.id,
      after: { lines: input.lines, fullyReceived },
    });
    return updated;
  });
}
