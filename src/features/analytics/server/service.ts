import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { listStock } from "@/features/inventory/server/service";
import type { DateRangeInput } from "../schemas";

function rangeBounds(from: string, to: string) {
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

export async function revenueByDay(scopedDb: TenantScopedClient, input: DateRangeInput) {
  const { start, end } = rangeBounds(input.from, input.to);
  const orders = await scopedDb.order.findMany({
    where: { locationId: input.locationId, createdAt: { gte: start, lt: end } },
    select: { createdAt: true, totalMinor: true },
  });

  const byDay = new Map<string, number>();
  for (const order of orders) {
    const day = order.createdAt.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + order.totalMinor);
  }

  const days: { date: string; revenueMinor: number }[] = [];
  for (let d = new Date(start); d < end; d = new Date(d.getTime() + 86400000)) {
    const key = d.toISOString().slice(0, 10);
    days.push({ date: key, revenueMinor: byDay.get(key) ?? 0 });
  }
  return days;
}

export async function topServices(scopedDb: TenantScopedClient, input: DateRangeInput) {
  const { start, end } = rangeBounds(input.from, input.to);
  const lines = await scopedDb.orderLineItem.findMany({
    where: {
      kind: "SERVICE",
      order: { locationId: input.locationId, createdAt: { gte: start, lt: end } },
    },
    include: { service: { select: { id: true, name: true } } },
  });

  const byService = new Map<string, { name: string; revenueMinor: number; count: number }>();
  for (const line of lines) {
    if (!line.service) continue;
    const existing = byService.get(line.service.id) ?? {
      name: line.service.name,
      revenueMinor: 0,
      count: 0,
    };
    existing.revenueMinor += line.totalMinor;
    existing.count += line.quantity;
    byService.set(line.service.id, existing);
  }
  return [...byService.entries()]
    .map(([serviceId, v]) => ({ serviceId, ...v }))
    .sort((a, b) => b.revenueMinor - a.revenueMinor);
}

export async function topStaff(scopedDb: TenantScopedClient, input: DateRangeInput) {
  const { start, end } = rangeBounds(input.from, input.to);
  const services = await scopedDb.appointmentService.findMany({
    where: {
      startAt: { gte: start, lt: end },
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      appointment: { locationId: input.locationId },
    },
    include: { staff: { include: { member: { include: { user: { select: { name: true } } } } } } },
  });

  const byStaff = new Map<string, { name: string; revenueMinor: number; count: number }>();
  for (const svc of services) {
    const name = svc.staff.member.user.name ?? "Unknown";
    const existing = byStaff.get(svc.staffId) ?? { name, revenueMinor: 0, count: 0 };
    existing.revenueMinor += svc.priceMinor;
    existing.count += 1;
    byStaff.set(svc.staffId, existing);
  }
  return [...byStaff.entries()]
    .map(([staffId, v]) => ({ staffId, ...v }))
    .sort((a, b) => b.revenueMinor - a.revenueMinor);
}

export async function paymentMethodMix(scopedDb: TenantScopedClient, input: DateRangeInput) {
  const { start, end } = rangeBounds(input.from, input.to);
  const payments = await scopedDb.orderPayment.findMany({
    where: { order: { locationId: input.locationId, createdAt: { gte: start, lt: end } } },
  });

  const byMethod = new Map<string, number>();
  for (const payment of payments) {
    const net = payment.amountMinor - payment.refundedMinor;
    byMethod.set(payment.method, (byMethod.get(payment.method) ?? 0) + net);
  }
  return [...byMethod.entries()].map(([method, revenueMinor]) => ({ method, revenueMinor }));
}

export async function customerGrowth(scopedDb: TenantScopedClient, input: DateRangeInput) {
  const { start, end } = rangeBounds(input.from, input.to);
  const rangeMs = end.getTime() - start.getTime();
  const priorStart = new Date(start.getTime() - rangeMs);

  const [current, prior] = await Promise.all([
    scopedDb.customer.count({ where: { createdAt: { gte: start, lt: end } } }),
    scopedDb.customer.count({ where: { createdAt: { gte: priorStart, lt: start } } }),
  ]);

  const growthPercent = prior > 0 ? ((current - prior) / prior) * 100 : current > 0 ? 100 : 0;
  return { current, prior, growthPercent };
}

export async function inventorySnapshot(scopedDb: TenantScopedClient, locationId: string) {
  const stock = await listStock(scopedDb, locationId);
  const valueMinor = stock.reduce(
    (sum, row) => sum + row.quantityOnHand * row.product.costMinor,
    0,
  );
  const lowStockCount = stock.filter(
    (row) => row.quantityOnHand < row.product.reorderThreshold,
  ).length;
  return { valueMinor, lowStockCount, productCount: stock.length };
}

/**
 * Gross profit only — revenue minus the cost of goods actually moved (sold or consumed), not a
 * net-profit figure. Staff labor cost isn't modeled anywhere in this app (phase-11-analytics.md
 * §0), so this deliberately doesn't claim to be one.
 */
export async function grossProfit(scopedDb: TenantScopedClient, input: DateRangeInput) {
  const { start, end } = rangeBounds(input.from, input.to);
  const [orders, movements] = await Promise.all([
    scopedDb.order.findMany({
      where: { locationId: input.locationId, createdAt: { gte: start, lt: end } },
      select: { totalMinor: true },
    }),
    scopedDb.stockMovement.findMany({
      where: {
        locationId: input.locationId,
        kind: { in: ["SOLD", "CONSUMED"] },
        createdAt: { gte: start, lt: end },
      },
      include: { product: { select: { costMinor: true } } },
    }),
  ]);

  const revenueMinor = orders.reduce((sum, o) => sum + o.totalMinor, 0);
  const cogsMinor = movements.reduce(
    (sum, m) => sum + Math.abs(m.quantityDelta) * m.product.costMinor,
    0,
  );
  return { revenueMinor, cogsMinor, grossProfitMinor: revenueMinor - cogsMinor };
}

/** ponytail: naive trailing-30-day daily average projected forward — see phase-11-analytics.md §0. */
export async function revenueForecast(scopedDb: TenantScopedClient, locationId: string) {
  const end = new Date();
  const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
  const orders = await scopedDb.order.findMany({
    where: { locationId, createdAt: { gte: start, lt: end } },
    select: { totalMinor: true },
  });
  const totalMinor = orders.reduce((sum, o) => sum + o.totalMinor, 0);
  const avgDailyRevenueMinor = Math.round(totalMinor / 30);
  return { avgDailyRevenueMinor, projected30DayMinor: avgDailyRevenueMinor * 30 };
}
