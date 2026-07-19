import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { emailProvider } from "@/server/email";
import { messageProvider } from "@/server/messaging";
import type { CreateCampaignInput, AudienceFilterInput } from "../schemas";

interface AudienceFilter {
  audienceType: "ALL" | "TAG" | "BIRTHDAY_MONTH" | "INACTIVE_DAYS";
  audienceTag?: string | null;
  audienceInactiveDays?: number | null;
}

async function resolveAudience(scopedDb: TenantScopedClient, filter: AudienceFilter) {
  if (filter.audienceType === "ALL") {
    return scopedDb.customer.findMany({ where: { status: "ACTIVE" } });
  }
  if (filter.audienceType === "TAG") {
    // No tag chosen yet is a normal transient state while the form is still being filled
    // (previewAudience fires on every keystroke) — an empty audience, not an error.
    if (!filter.audienceTag) return [];
    return scopedDb.customer.findMany({
      where: { status: "ACTIVE", tags: { has: filter.audienceTag } },
    });
  }
  if (filter.audienceType === "BIRTHDAY_MONTH") {
    // No portable Prisma "extract month" filter — the active-customer count this scans is small
    // enough (a single org's roster) that filtering in JS beats reaching for raw SQL here.
    const month = new Date().getUTCMonth();
    const all = await scopedDb.customer.findMany({
      where: { status: "ACTIVE", dateOfBirth: { not: null } },
    });
    return all.filter((c) => c.dateOfBirth!.getUTCMonth() === month);
  }
  // INACTIVE_DAYS
  if (!filter.audienceInactiveDays) return [];
  const cutoff = new Date(Date.now() - filter.audienceInactiveDays * 24 * 60 * 60 * 1000);
  const all = await scopedDb.customer.findMany({
    where: { status: "ACTIVE" },
    include: { appointments: { select: { startAt: true }, orderBy: { startAt: "desc" }, take: 1 } },
  });
  return all.filter((c) => c.appointments.length === 0 || c.appointments[0]!.startAt < cutoff);
}

export function interpolate(
  template: string,
  customer: { name: string; loyaltyPoints: number; walletBalanceMinor: number },
) {
  return template
    .replaceAll("{{name}}", customer.name)
    .replaceAll("{{loyaltyPoints}}", String(customer.loyaltyPoints))
    .replaceAll("{{walletBalance}}", (customer.walletBalanceMinor / 100).toFixed(2));
}

export async function listCampaigns(scopedDb: TenantScopedClient) {
  return scopedDb.campaign.findMany({ orderBy: { createdAt: "desc" } });
}

export async function getCampaign(scopedDb: TenantScopedClient, campaignId: string) {
  const campaign = await scopedDb.campaign.findFirst({
    where: { id: campaignId },
    include: { recipients: { include: { customer: { select: { id: true, name: true } } } } },
  });
  if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found." });
  return campaign;
}

export async function previewAudience(scopedDb: TenantScopedClient, filter: AudienceFilterInput) {
  const audience = await resolveAudience(scopedDb, filter);
  return { count: audience.length, sample: audience.slice(0, 5).map((c) => c.name) };
}

export async function createCampaign(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateCampaignInput,
) {
  return scopedDb.$transaction(async (tx) => {
    const campaign = await tx.campaign.create({
      data: {
        organizationId,
        name: input.name,
        channel: input.channel,
        audienceType: input.audienceType,
        audienceTag: input.audienceTag,
        audienceInactiveDays: input.audienceInactiveDays,
        subject: input.subject,
        body: input.body,
        createdByUserId: actorUserId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "campaign.created",
      entityType: "Campaign",
      entityId: campaign.id,
      after: { name: campaign.name, channel: campaign.channel },
    });
    return campaign;
  });
}

export async function deleteCampaign(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  campaignId: string,
) {
  const campaign = await scopedDb.campaign.findFirst({ where: { id: campaignId } });
  if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found." });
  if (campaign.status === "SENT") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "A sent campaign is history, not deletable.",
    });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.campaign.delete({ where: { id: campaignId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "campaign.deleted",
      entityType: "Campaign",
      entityId: campaignId,
      before: { name: campaign.name },
    });
  });
}

export async function sendCampaign(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  campaignId: string,
) {
  const campaign = await scopedDb.campaign.findFirst({ where: { id: campaignId } });
  if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found." });
  if (campaign.status === "SENT") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign was already sent." });
  }

  const audience = await resolveAudience(scopedDb, campaign);

  let sentCount = 0;
  let failedCount = 0;
  for (const customer of audience) {
    const subject = campaign.subject ? interpolate(campaign.subject, customer) : undefined;
    const body = interpolate(campaign.body, customer);
    let status: "SENT" | "FAILED" = "SENT";
    let error: string | undefined;

    try {
      if (campaign.channel === "EMAIL") {
        if (!customer.email) throw new Error("No email on file.");
        await emailProvider.send({
          to: customer.email,
          subject: subject ?? campaign.name,
          html: `<p>${body}</p>`,
          text: body,
        });
      } else {
        if (!customer.phone) throw new Error("No phone on file.");
        await messageProvider.send({ to: customer.phone, channel: campaign.channel, body });
      }
    } catch (err) {
      status = "FAILED";
      error = err instanceof Error ? err.message : "Send failed.";
    }

    await scopedDb.$transaction(async (tx) => {
      await tx.campaignRecipient.create({
        data: { organizationId, campaignId, customerId: customer.id, status, error },
      });
      if (status === "SENT") {
        await tx.customerCommunication.create({
          data: {
            organizationId,
            customerId: customer.id,
            channel: campaign.channel,
            direction: "OUTBOUND",
            subject,
            body,
            createdByUserId: actorUserId,
          },
        });
      }
    });

    if (status === "SENT") sentCount++;
    else failedCount++;
  }

  return scopedDb.$transaction(async (tx) => {
    const updated = await tx.campaign.update({
      where: { id: campaignId },
      data: { status: "SENT", sentAt: new Date(), sentCount, failedCount },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "campaign.sent",
      entityType: "Campaign",
      entityId: campaignId,
      after: { sentCount, failedCount },
    });
    return updated;
  });
}
