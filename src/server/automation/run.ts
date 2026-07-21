import type { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { emailProvider } from "@/server/email";
import { messageProvider } from "@/server/messaging";
import { sendPushJob } from "@/server/notify";
import { interpolate } from "@/features/campaigns/server/service";

export type WorkflowTriggerType =
  | "APPOINTMENT_CANCELLED"
  | "APPOINTMENT_COMPLETED"
  | "CUSTOMER_CREATED"
  | "ORDER_COMPLETED"
  | "LOW_STOCK";

export interface TriggerContext {
  customerId?: string;
  appointmentId?: string;
  orderId?: string;
  productId?: string;
  locationId?: string;
  serviceId?: string;
}

interface ActionResult {
  actionType: string;
  success: boolean;
  error?: string;
}

/**
 * Runs every active workflow matching this trigger, synchronously, right now — no delays, no
 * retries (phase-14-automation-engine.md §0: this app has no durable job scheduler, so every
 * action runs in the same request that caused the trigger). Called *after* the transaction that
 * caused the trigger has committed — actions send real emails/messages, a network call, which per
 * this app's own established rule (src/server/notify.ts) must never happen inside an open
 * transaction.
 */
export async function runWorkflows(
  scopedDb: TenantScopedClient,
  organizationId: string,
  triggerType: WorkflowTriggerType,
  context: TriggerContext,
): Promise<void> {
  const workflows = await scopedDb.workflow.findMany({
    where: { triggerType, isActive: true },
    include: { actions: { orderBy: { sortOrder: "asc" } } },
  });
  if (workflows.length === 0) return;

  for (const workflow of workflows) {
    const actionResults: ActionResult[] = [];
    for (const action of workflow.actions) {
      try {
        await executeAction(scopedDb, organizationId, action.actionType, action.config, context);
        actionResults.push({ actionType: action.actionType, success: true });
      } catch (err) {
        actionResults.push({
          actionType: action.actionType,
          success: false,
          error: err instanceof Error ? err.message : "Action failed.",
        });
      }
    }
    await scopedDb.workflowRun.create({
      data: {
        organizationId,
        workflowId: workflow.id,
        triggerContext: context as unknown as Prisma.InputJsonValue,
        actionResults: actionResults as unknown as Prisma.InputJsonValue,
      },
    });
  }
}

async function executeAction(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actionType: string,
  config: unknown,
  context: TriggerContext,
): Promise<void> {
  switch (actionType) {
    case "NOTIFY_OWNER": {
      const owner = await scopedDb.organizationMember.findFirst({
        where: { role: { isOwnerRole: true }, status: "ACTIVE" },
      });
      if (!owner) throw new Error("No active owner to notify.");
      const { message } = config as { message?: string };
      const title = "Workflow alert";
      const body = message ?? "A workflow you set up just ran.";
      await scopedDb.notification.create({
        data: { userId: owner.userId, organizationId, category: "automation", title, body },
      });
      await sendPushJob({ userId: owner.userId, title, body });
      break;
    }
    case "SEND_CUSTOMER_MESSAGE": {
      if (!context.customerId) throw new Error("This trigger has no customer to message.");
      const customer = await scopedDb.customer.findFirst({ where: { id: context.customerId } });
      if (!customer) throw new Error("Customer not found.");
      const { message, channel } = config as {
        message: string;
        channel: "EMAIL" | "SMS" | "WHATSAPP";
      };
      const body = interpolate(message, customer);
      if (channel === "EMAIL") {
        if (!customer.email) throw new Error("This customer has no email on file.");
        await emailProvider.send({
          to: customer.email,
          subject: "A message from us",
          html: `<p>${body}</p>`,
          text: body,
        });
      } else {
        if (!customer.phone) throw new Error("This customer has no phone on file.");
        await messageProvider.send({ to: customer.phone, channel, body });
      }
      await scopedDb.customerCommunication.create({
        data: {
          organizationId,
          customerId: customer.id,
          channel,
          direction: "OUTBOUND",
          body,
          isRead: true,
        },
      });
      break;
    }
    case "ADD_CUSTOMER_TAG": {
      if (!context.customerId) throw new Error("This trigger has no customer to tag.");
      const customer = await scopedDb.customer.findFirst({ where: { id: context.customerId } });
      if (!customer) throw new Error("Customer not found.");
      const { tag } = config as { tag: string };
      if (!customer.tags.includes(tag)) {
        await scopedDb.customer.update({
          where: { id: customer.id },
          data: { tags: { push: tag } },
        });
      }
      break;
    }
    case "NOTIFY_WAITLIST": {
      if (!context.serviceId || !context.locationId) {
        throw new Error("This trigger has no service/location to match waitlist entries against.");
      }
      const entries = await scopedDb.waitlistEntry.findMany({
        where: { serviceId: context.serviceId, locationId: context.locationId, status: "WAITING" },
        include: { customer: { select: { email: true } } },
      });
      for (const entry of entries) {
        if (entry.customer.email) {
          await emailProvider.send({
            to: entry.customer.email,
            subject: "A slot just opened up",
            html: "<p>A slot just opened for a service you're waiting on — book now before it's gone.</p>",
            text: "A slot just opened for a service you're waiting on — book now before it's gone.",
          });
        }
      }
      break;
    }
    default:
      throw new Error(`Unknown action type: ${actionType}`);
  }
}
