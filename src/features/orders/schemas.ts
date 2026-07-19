import { z } from "zod";

const lineItemKind = z.enum([
  "SERVICE",
  "GIFT_CARD_PRODUCT",
  "MEMBERSHIP_PLAN",
  "PACKAGE",
  "PACKAGE_REDEMPTION",
  "WALLET_TOPUP",
  "PRODUCT",
]);

const checkoutLineSchema = z.object({
  kind: lineItemKind,
  serviceId: z.uuid().optional(),
  giftCardProductId: z.uuid().optional(),
  membershipPlanId: z.uuid().optional(),
  packageId: z.uuid().optional(),
  customerPackageId: z.uuid().optional(),
  packageItemId: z.uuid().optional(),
  productId: z.uuid().optional(),
  quantity: z.number().int().min(1).default(1),
  staffId: z.uuid().optional(),
  // Dollar amount, only used by WALLET_TOPUP (no catalog price to snapshot from).
  amount: z.number().min(0).optional(),
});
export type CheckoutLineInput = z.infer<typeof checkoutLineSchema>;

const checkoutPaymentSchema = z.object({
  method: z.enum(["CASH", "CARD", "WALLET", "GIFT_CARD"]),
  amountMinor: z.number().int().min(1),
  giftCardCode: z.string().trim().optional(),
});
export type CheckoutPaymentInput = z.infer<typeof checkoutPaymentSchema>;

export const checkoutSchema = z.object({
  locationId: z.uuid(),
  customerId: z.uuid().optional(),
  appointmentId: z.uuid().optional(),
  lines: z.array(checkoutLineSchema).min(1, "Add at least one line item."),
  couponCode: z.string().trim().optional(),
  tipMinor: z.number().int().min(0).default(0),
  tipStaffId: z.uuid().optional(),
  payments: z.array(checkoutPaymentSchema).min(1, "Add at least one payment."),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const listOrdersSchema = z.object({
  locationId: z.uuid(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.")
    .optional(),
  customerId: z.uuid().optional(),
});
export type ListOrdersInput = z.infer<typeof listOrdersSchema>;

export const orderIdSchema = z.object({ orderId: z.uuid() });

export const refundPaymentSchema = z.object({
  paymentId: z.uuid(),
  amountMinor: z.number().int().min(1),
  reason: z.string().trim().max(500).optional(),
});
export type RefundPaymentInput = z.infer<typeof refundPaymentSchema>;
