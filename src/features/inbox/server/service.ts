import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { emailProvider } from "@/server/email";
import { messageProvider } from "@/server/messaging";
import { interpolate } from "@/features/campaigns/server/service";
import type { ListInboxInput, SendMessageInput, AssignThreadInput } from "../schemas";

const INBOX_INCLUDE = {
  customer: { select: { id: true, name: true, email: true, phone: true } },
  assignedTo: { select: { id: true, name: true } },
  file: { select: { id: true, originalFilename: true } },
} as const;

export async function listInbox(scopedDb: TenantScopedClient, filter: ListInboxInput) {
  return scopedDb.customerCommunication.findMany({
    where: {
      channel: filter.channel,
      assignedToUserId: filter.assignedToUserId,
      isRead: filter.unreadOnly ? false : undefined,
    },
    include: INBOX_INCLUDE,
    orderBy: { occurredAt: "desc" },
    take: 100,
  });
}

export async function sendMessage(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: SendMessageInput,
) {
  const customer = await scopedDb.customer.findFirst({ where: { id: input.customerId } });
  if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });

  // A reply always has exactly one known recipient (unlike a Campaign blast), so template
  // placeholders are interpolated before sending rather than going out as literal {{name}}.
  const subject = input.subject ? interpolate(input.subject, customer) : undefined;
  const body = interpolate(input.body, customer);

  if (!input.isInternalNote) {
    if (input.channel === "EMAIL") {
      if (!customer.email)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This customer has no email on file.",
        });
      await emailProvider.send({
        to: customer.email,
        subject: subject ?? "Message from us",
        html: `<p>${body}</p>`,
        text: body,
      });
    } else {
      if (!customer.phone)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This customer has no phone on file.",
        });
      await messageProvider.send({ to: customer.phone, channel: input.channel, body });
    }
  }

  return scopedDb.$transaction(async (tx) => {
    const communication = await tx.customerCommunication.create({
      data: {
        organizationId,
        customerId: input.customerId,
        channel: input.channel,
        direction: "OUTBOUND",
        subject,
        body,
        fileId: input.fileId,
        isInternalNote: input.isInternalNote,
        isRead: true,
        createdByUserId: actorUserId,
      },
      include: INBOX_INCLUDE,
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: input.isInternalNote ? "inbox.note_added" : "inbox.message_sent",
      entityType: "CustomerCommunication",
      entityId: communication.id,
      after: { customerId: input.customerId, channel: input.channel },
    });
    return communication;
  });
}

export async function assignThread(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AssignThreadInput,
) {
  const communication = await scopedDb.customerCommunication.findFirst({
    where: { id: input.communicationId },
  });
  if (!communication) throw new TRPCError({ code: "NOT_FOUND", message: "Message not found." });

  return scopedDb.$transaction(async (tx) => {
    const updated = await tx.customerCommunication.update({
      where: { id: input.communicationId },
      data: { assignedToUserId: input.assignedToUserId },
      include: INBOX_INCLUDE,
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "inbox.assigned",
      entityType: "CustomerCommunication",
      entityId: input.communicationId,
      after: { assignedToUserId: input.assignedToUserId },
    });
    return updated;
  });
}

export async function markRead(scopedDb: TenantScopedClient, communicationId: string) {
  const communication = await scopedDb.customerCommunication.findFirst({
    where: { id: communicationId },
  });
  if (!communication) throw new TRPCError({ code: "NOT_FOUND", message: "Message not found." });
  return scopedDb.customerCommunication.update({
    where: { id: communicationId },
    data: { isRead: true },
  });
}
