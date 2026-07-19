import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { aiProvider as defaultAiProvider, type AiProvider } from "@/server/ai";
import * as analyticsService from "@/features/analytics/server/service";
import type {
  BusinessInsightsInput,
  CustomerSummaryInput,
  SuggestCampaignMessageInput,
  SuggestReplyInput,
} from "../schemas";

const SYSTEM_PROMPT =
  "You are a business analyst for a salon/appointment-based business management platform. " +
  "Be concise, concrete, and specific to the numbers given. No filler, no generic advice that " +
  "doesn't reference the actual data provided.";

export async function generateBusinessInsights(
  scopedDb: TenantScopedClient,
  input: BusinessInsightsInput,
  provider: AiProvider = defaultAiProvider,
) {
  const [revenue, topServices, growth, inventory, profit] = await Promise.all([
    analyticsService.revenueByDay(scopedDb, input),
    analyticsService.topServices(scopedDb, input),
    analyticsService.customerGrowth(scopedDb, input),
    analyticsService.inventorySnapshot(scopedDb, input.locationId),
    analyticsService.grossProfit(scopedDb, input),
  ]);

  const totalRevenue = revenue.reduce((sum, d) => sum + d.revenueMinor, 0);
  const prompt = [
    `Period: ${input.from} to ${input.to}`,
    `Total revenue: $${(totalRevenue / 100).toFixed(2)}`,
    `Gross profit: $${(profit.grossProfitMinor / 100).toFixed(2)} (COGS: $${(profit.cogsMinor / 100).toFixed(2)})`,
    `New customers this period: ${growth.current} (prior period: ${growth.prior}, ${growth.growthPercent.toFixed(0)}% change)`,
    `Top services: ${
      topServices
        .slice(0, 5)
        .map((s) => `${s.name} ($${(s.revenueMinor / 100).toFixed(2)}, ${s.count} bookings)`)
        .join("; ") || "none"
    }`,
    `Inventory: $${(inventory.valueMinor / 100).toFixed(2)} on hand, ${inventory.lowStockCount} products below reorder threshold`,
    "",
    "Give a 2-3 sentence summary of how the business is doing, then 2-3 specific, actionable recommendations based on these numbers.",
  ].join("\n");

  return provider.generate({ system: SYSTEM_PROMPT, prompt, maxTokens: 600 });
}

export async function generateCustomerSummary(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CustomerSummaryInput,
  provider: AiProvider = defaultAiProvider,
) {
  const customer = await scopedDb.customer.findFirst({ where: { id: input.customerId } });
  if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });

  const appointments = await scopedDb.appointment.findMany({
    where: { customerId: input.customerId, status: { notIn: ["CANCELLED"] } },
    include: { services: { include: { service: { select: { name: true } } } } },
    orderBy: { startAt: "desc" },
    take: 20,
  });
  const orders = await scopedDb.order.findMany({ where: { customerId: input.customerId } });
  const totalSpendMinor = orders.reduce((sum, o) => sum + o.totalMinor, 0);

  // Deliberately excludes medical notes/allergies (encrypted PII/PHI, ARCHITECTURE.md §5) and
  // free-text staff notes — only structured, non-sensitive visit/spend data goes to a third-party
  // API. This is a scope boundary, not an oversight (phase-12-ai-layer.md §1).
  const prompt = [
    `Customer since: ${customer.createdAt.toISOString().slice(0, 10)}`,
    `Tags: ${customer.tags.join(", ") || "none"}`,
    `Total visits: ${appointments.length}`,
    `Total spend: $${(totalSpendMinor / 100).toFixed(2)}`,
    `Loyalty points: ${customer.loyaltyPoints}`,
    `Services booked: ${
      [...new Set(appointments.flatMap((a) => a.services.map((s) => s.service.name)))].join(", ") ||
      "none"
    }`,
    `Last visit: ${appointments[0]?.startAt.toISOString().slice(0, 10) ?? "never"}`,
    "",
    "Write a 2-3 sentence customer profile summary a front-desk staff member could glance at before this customer's next appointment — their preferences and value to the business, not a recap of the raw numbers above.",
  ].join("\n");

  const summary = await provider.generate({ system: SYSTEM_PROMPT, prompt, maxTokens: 300 });

  await scopedDb.$transaction(async (tx) => {
    await tx.customer.update({ where: { id: input.customerId }, data: { aiSummary: summary } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "customer.ai_summary_generated",
      entityType: "Customer",
      entityId: input.customerId,
    });
  });

  return summary;
}

export async function suggestCampaignMessage(
  input: SuggestCampaignMessageInput,
  provider: AiProvider = defaultAiProvider,
) {
  const audienceDescription: Record<SuggestCampaignMessageInput["audienceType"], string> = {
    ALL: "all customers",
    TAG: "a specific tagged segment of customers",
    BIRTHDAY_MONTH: "customers with a birthday this month",
    INACTIVE_DAYS: "customers who haven't booked in a while (a win-back message)",
  };

  const prompt = [
    `Campaign name: ${input.name}`,
    `Channel: ${input.channel}`,
    `Audience: ${audienceDescription[input.audienceType]}`,
    "",
    "Draft a short marketing message for this campaign. Use {{name}} as a placeholder for the customer's name.",
    input.channel === "EMAIL"
      ? "Respond with exactly two lines: the subject line, then a blank line, then the email body."
      : `Respond with just the message body — keep it under 300 characters, appropriate for ${input.channel}.`,
  ].join("\n");

  return provider.generate({ system: SYSTEM_PROMPT, prompt, maxTokens: 400 });
}

export async function suggestReply(
  scopedDb: TenantScopedClient,
  input: SuggestReplyInput,
  provider: AiProvider = defaultAiProvider,
) {
  const customer = await scopedDb.customer.findFirst({ where: { id: input.customerId } });
  if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });

  const recent = await scopedDb.customerCommunication.findMany({
    where: { customerId: input.customerId, isInternalNote: false },
    orderBy: { occurredAt: "desc" },
    take: 10,
  });
  const thread = [...recent]
    .reverse()
    .map(
      (m) => `[${m.direction}, ${m.channel}] ${m.subject ? `${m.subject}: ` : ""}${m.body ?? ""}`,
    )
    .join("\n");

  const prompt = [
    `Customer: ${customer.name}`,
    "Recent conversation history (oldest first):",
    thread || "(no prior messages)",
    "",
    "Draft a reply to the most recent message in this thread. Keep it natural and appropriately brief for the channel used.",
  ].join("\n");

  return provider.generate({ system: SYSTEM_PROMPT, prompt, maxTokens: 400 });
}
