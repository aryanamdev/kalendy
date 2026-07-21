import { TRPCError } from "@trpc/server";
import { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { runWorkflows } from "@/server/automation/run";
import { dispatchWebhooks } from "@/server/webhooks/dispatch";
import type {
  CreateProductInput,
  UpdateProductInput,
  AdjustStockInput,
  CreateTransferInput,
} from "../schemas";

const PRODUCT_INCLUDE = {
  consumptionLinks: { include: { service: { select: { id: true, name: true } } } },
} as const;

export async function listProducts(scopedDb: TenantScopedClient) {
  return scopedDb.product.findMany({ include: PRODUCT_INCLUDE, orderBy: { name: "asc" } });
}

export async function createProduct(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateProductInput,
) {
  try {
    return await scopedDb.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          organizationId,
          name: input.name,
          sku: input.sku.toUpperCase(),
          barcode: input.barcode,
          costMinor: Math.round(input.cost * 100),
          priceMinor: input.price !== undefined ? Math.round(input.price * 100) : undefined,
          reorderThreshold: input.reorderThreshold,
        },
      });
      if (input.consumption.length > 0) {
        await tx.serviceProductConsumption.createMany({
          data: input.consumption.map((c) => ({
            organizationId,
            productId: product.id,
            serviceId: c.serviceId,
            quantityPerService: c.quantityPerService,
          })),
        });
      }
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "product.created",
        entityType: "Product",
        entityId: product.id,
        after: { name: product.name, sku: product.sku },
      });
      return product;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new TRPCError({ code: "CONFLICT", message: "A product with this SKU already exists." });
    }
    throw error;
  }
}

export async function updateProduct(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateProductInput,
) {
  const before = await scopedDb.product.findFirst({ where: { id: input.productId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found." });

  try {
    return await scopedDb.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: input.productId },
        data: {
          name: input.name,
          sku: input.sku?.toUpperCase(),
          barcode: input.barcode,
          costMinor: input.cost !== undefined ? Math.round(input.cost * 100) : undefined,
          priceMinor: input.price !== undefined ? Math.round(input.price * 100) : undefined,
          reorderThreshold: input.reorderThreshold,
          status: input.status,
        },
      });
      if (input.consumption) {
        // Replace atomically, same pattern as package items (phase-4 §4.2).
        await tx.serviceProductConsumption.deleteMany({ where: { productId: input.productId } });
        await tx.serviceProductConsumption.createMany({
          data: input.consumption.map((c) => ({
            organizationId,
            productId: input.productId,
            serviceId: c.serviceId,
            quantityPerService: c.quantityPerService,
          })),
        });
      }
      await recordAudit(tx, {
        organizationId,
        actorUserId,
        action: "product.updated",
        entityType: "Product",
        entityId: product.id,
        before: { name: before.name },
        after: { name: product.name },
      });
      return product;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new TRPCError({ code: "CONFLICT", message: "A product with this SKU already exists." });
    }
    throw error;
  }
}

export async function deleteProduct(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  productId: string,
) {
  const product = await scopedDb.product.findFirst({ where: { id: productId } });
  if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.product.delete({ where: { id: productId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "product.deleted",
      entityType: "Product",
      entityId: productId,
      before: { name: product.name, sku: product.sku },
    });
  });
}

/** Every active product at a location, defaulting to 0 for products with no stock row yet. */
export async function listStock(scopedDb: TenantScopedClient, locationId: string) {
  const [products, stockRows] = await Promise.all([
    scopedDb.product.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" } }),
    scopedDb.productStock.findMany({ where: { locationId } }),
  ]);
  const stockByProduct = new Map(stockRows.map((s) => [s.productId, s]));
  return products.map((product) => ({
    product,
    quantityOnHand: stockByProduct.get(product.id)?.quantityOnHand ?? 0,
  }));
}

export async function lowStock(scopedDb: TenantScopedClient, locationId: string) {
  const stock = await listStock(scopedDb, locationId);
  return stock.filter((row) => row.quantityOnHand < row.product.reorderThreshold);
}

export async function expiringSoon(
  scopedDb: TenantScopedClient,
  locationId: string,
  withinDays: number,
) {
  const now = new Date();
  const horizon = new Date(now.getTime() + withinDays * 24 * 60 * 60 * 1000);
  return scopedDb.stockMovement.findMany({
    where: { locationId, kind: "RECEIVED", expiresAt: { gte: now, lte: horizon } },
    include: { product: { select: { id: true, name: true, sku: true } } },
    orderBy: { expiresAt: "asc" },
  });
}

/**
 * ponytail: naive linear projection (30-day average daily SOLD+CONSUMED volume), not a real
 * demand-forecasting model — no seasonality, no trend. Upgrade path: a proper trend model if this
 * proves too noisy for the reorder decisions people actually make from it.
 */
export async function forecast(scopedDb: TenantScopedClient, locationId: string) {
  const stock = await listStock(scopedDb, locationId);
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const movements = await scopedDb.stockMovement.findMany({
    where: { locationId, kind: { in: ["SOLD", "CONSUMED"] }, createdAt: { gte: since } },
  });
  const usageByProduct = new Map<string, number>();
  for (const m of movements) {
    usageByProduct.set(
      m.productId,
      (usageByProduct.get(m.productId) ?? 0) + Math.abs(m.quantityDelta),
    );
  }
  return stock.map((row) => {
    const avgDailyUsage = (usageByProduct.get(row.product.id) ?? 0) / 30;
    return {
      product: row.product,
      quantityOnHand: row.quantityOnHand,
      avgDailyUsage,
      daysRemaining: avgDailyUsage > 0 ? row.quantityOnHand / avgDailyUsage : null,
    };
  });
}

export async function adjustStock(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AdjustStockInput,
) {
  const product = await scopedDb.product.findFirst({ where: { id: input.productId } });
  if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found." });

  const stock = await scopedDb.$transaction(async (tx) => {
    const stock = await tx.productStock.upsert({
      where: { productId_locationId: { productId: input.productId, locationId: input.locationId } },
      create: {
        organizationId,
        productId: input.productId,
        locationId: input.locationId,
        quantityOnHand: input.quantityDelta,
      },
      update: { quantityOnHand: { increment: input.quantityDelta } },
    });
    await tx.stockMovement.create({
      data: {
        organizationId,
        productId: input.productId,
        locationId: input.locationId,
        kind: "ADJUSTED",
        quantityDelta: input.quantityDelta,
        reason: input.reason,
        createdByUserId: actorUserId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "product.stock_adjusted",
      entityType: "Product",
      entityId: input.productId,
      after: {
        quantityDelta: input.quantityDelta,
        reason: input.reason,
        newQuantity: stock.quantityOnHand,
      },
    });
    return stock;
  });

  if (input.quantityDelta < 0 && stock.quantityOnHand < product.reorderThreshold) {
    const context = { productId: input.productId, locationId: input.locationId };
    await runWorkflows(scopedDb, organizationId, "LOW_STOCK", context);
    await dispatchWebhooks(scopedDb, organizationId, "LOW_STOCK", context);
  }
  return stock;
}

export async function listTransfers(scopedDb: TenantScopedClient, locationId?: string) {
  return scopedDb.stockTransfer.findMany({
    where: locationId ? { OR: [{ fromLocationId: locationId }, { toLocationId: locationId }] } : {},
    include: {
      product: { select: { id: true, name: true, sku: true } },
      fromLocation: { select: { id: true, name: true } },
      toLocation: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function createTransfer(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateTransferInput,
) {
  if (input.fromLocationId === input.toLocationId) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Source and destination locations must differ.",
    });
  }
  const product = await scopedDb.product.findFirst({ where: { id: input.productId } });
  if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found." });

  const sourceStock = await scopedDb.productStock.findFirst({
    where: { productId: input.productId, locationId: input.fromLocationId },
  });
  if ((sourceStock?.quantityOnHand ?? 0) < input.quantity) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Not enough stock at the source location.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    await tx.productStock.update({
      where: { id: sourceStock!.id },
      data: { quantityOnHand: { decrement: input.quantity } },
    });
    await tx.productStock.upsert({
      where: {
        productId_locationId: { productId: input.productId, locationId: input.toLocationId },
      },
      create: {
        organizationId,
        productId: input.productId,
        locationId: input.toLocationId,
        quantityOnHand: input.quantity,
      },
      update: { quantityOnHand: { increment: input.quantity } },
    });
    await tx.stockMovement.createMany({
      data: [
        {
          organizationId,
          productId: input.productId,
          locationId: input.fromLocationId,
          kind: "TRANSFER_OUT",
          quantityDelta: -input.quantity,
          createdByUserId: actorUserId,
        },
        {
          organizationId,
          productId: input.productId,
          locationId: input.toLocationId,
          kind: "TRANSFER_IN",
          quantityDelta: input.quantity,
          createdByUserId: actorUserId,
        },
      ],
    });
    const transfer = await tx.stockTransfer.create({
      data: {
        organizationId,
        productId: input.productId,
        fromLocationId: input.fromLocationId,
        toLocationId: input.toLocationId,
        quantity: input.quantity,
        createdByUserId: actorUserId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "product.stock_transferred",
      entityType: "Product",
      entityId: input.productId,
      after: {
        fromLocationId: input.fromLocationId,
        toLocationId: input.toLocationId,
        quantity: input.quantity,
      },
    });
    return transfer;
  });
}
