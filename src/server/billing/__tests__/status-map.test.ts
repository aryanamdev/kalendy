import { describe, expect, it } from "vitest";
import { mapStripeStatus } from "../status-map";
import { mapStripeInvoiceStatus } from "../invoice-status-map";

describe("mapStripeStatus()", () => {
  it("maps the common statuses 1:1", () => {
    expect(mapStripeStatus("trialing")).toBe("TRIALING");
    expect(mapStripeStatus("active")).toBe("ACTIVE");
    expect(mapStripeStatus("canceled")).toBe("CANCELED");
    expect(mapStripeStatus("paused")).toBe("PAUSED");
  });

  it("collapses payment-trouble statuses to PAST_DUE", () => {
    expect(mapStripeStatus("past_due")).toBe("PAST_DUE");
    expect(mapStripeStatus("unpaid")).toBe("PAST_DUE");
    expect(mapStripeStatus("incomplete")).toBe("PAST_DUE");
  });

  it("treats incomplete_expired as CANCELED", () => {
    expect(mapStripeStatus("incomplete_expired")).toBe("CANCELED");
  });
});

describe("mapStripeInvoiceStatus()", () => {
  it("maps every known Stripe invoice status", () => {
    expect(mapStripeInvoiceStatus("draft")).toBe("DRAFT");
    expect(mapStripeInvoiceStatus("open")).toBe("OPEN");
    expect(mapStripeInvoiceStatus("paid")).toBe("PAID");
    expect(mapStripeInvoiceStatus("void")).toBe("VOID");
    expect(mapStripeInvoiceStatus("uncollectible")).toBe("UNCOLLECTIBLE");
  });

  it("defaults an unrecognized/null status to OPEN rather than throwing", () => {
    expect(mapStripeInvoiceStatus(null)).toBe("OPEN");
  });
});
