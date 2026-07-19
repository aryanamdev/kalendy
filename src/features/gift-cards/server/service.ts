import { TRPCError } from "@trpc/server";
import { randomBytes } from "node:crypto";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type {
  CreateGiftCardProductInput,
  UpdateGiftCardProductInput,
  IssueGiftCardInput,
} from "../schemas";

export function generateGiftCardCode(): string {
  return `GC-${randomBytes(5).toString("hex").toUpperCase()}`;
}

export async function listGiftCardProducts(scopedDb: TenantScopedClient) {
  return scopedDb.giftCardProduct.findMany({ orderBy: { valueMinor: "asc" } });
}

export async function createGiftCardProduct(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateGiftCardProductInput,
) {
  const existing = await scopedDb.giftCardProduct.findFirst({ where: { name: input.name } });
  if (existing) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "A gift card with this name already exists.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    const product = await tx.giftCardProduct.create({
      data: { organizationId, name: input.name, valueMinor: Math.round(input.value * 100) },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "gift_card_product.created",
      entityType: "GiftCardProduct",
      entityId: product.id,
      after: { name: product.name, valueMinor: product.valueMinor },
    });
    return product;
  });
}

export async function updateGiftCardProduct(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateGiftCardProductInput,
) {
  const before = await scopedDb.giftCardProduct.findFirst({
    where: { id: input.giftCardProductId },
  });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Gift card not found." });

  return scopedDb.$transaction(async (tx) => {
    const product = await tx.giftCardProduct.update({
      where: { id: input.giftCardProductId },
      data: {
        name: input.name,
        valueMinor: input.value !== undefined ? Math.round(input.value * 100) : undefined,
        status: input.status,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "gift_card_product.updated",
      entityType: "GiftCardProduct",
      entityId: product.id,
      before: { name: before.name },
      after: { name: product.name },
    });
    return product;
  });
}

export async function deleteGiftCardProduct(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  giftCardProductId: string,
) {
  const product = await scopedDb.giftCardProduct.findFirst({ where: { id: giftCardProductId } });
  if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Gift card not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.giftCardProduct.delete({ where: { id: giftCardProductId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "gift_card_product.deleted",
      entityType: "GiftCardProduct",
      entityId: giftCardProductId,
      before: { name: product.name },
    });
  });
}

export async function issueGiftCard(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: IssueGiftCardInput,
) {
  if (input.customerId) {
    const customer = await scopedDb.customer.findFirst({ where: { id: input.customerId } });
    if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Customer not found." });
  }

  let code = generateGiftCardCode();
  if (await scopedDb.giftCard.findFirst({ where: { code } })) code = generateGiftCardCode();
  const valueMinor = Math.round(input.value * 100);

  return scopedDb.$transaction(async (tx) => {
    const card = await tx.giftCard.create({
      data: {
        organizationId,
        code,
        initialValueMinor: valueMinor,
        balanceMinor: valueMinor,
        purchasedByCustomerId: input.customerId,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "gift_card.issued",
      entityType: "GiftCard",
      entityId: card.id,
      after: { code: card.code, valueMinor },
    });
    return card;
  });
}

export async function getGiftCardByCode(scopedDb: TenantScopedClient, code: string) {
  const card = await scopedDb.giftCard.findFirst({ where: { code: code.toUpperCase() } });
  if (!card) throw new TRPCError({ code: "NOT_FOUND", message: "Gift card not found." });
  return card;
}

export async function listIssuedGiftCards(scopedDb: TenantScopedClient) {
  return scopedDb.giftCard.findMany({
    include: { purchasedByCustomer: { select: { id: true, name: true } } },
    orderBy: { issuedAt: "desc" },
  });
}
