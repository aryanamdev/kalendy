"use client";

import { useMemo, useState } from "react";
import type { inferRouterOutputs } from "@trpc/server";
import { Plus, Trash2, ShoppingCart, Lock, Unlock } from "lucide-react";
import type { AppRouter } from "@/server/api/root";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/layout/page-header";
import { FormField } from "@/components/layout/form-field";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { SalesHistory } from "./sales-history";

type LineKind =
  | "SERVICE"
  | "GIFT_CARD_PRODUCT"
  | "MEMBERSHIP_PLAN"
  | "PACKAGE"
  | "PACKAGE_REDEMPTION"
  | "WALLET_TOPUP"
  | "PRODUCT";
type PaymentMethod = "CASH" | "CARD" | "WALLET" | "GIFT_CARD";

interface CartLine {
  key: string;
  kind: LineKind;
  label: string;
  quantity: number;
  estimatedUnitPrice: number;
  serviceId?: string;
  giftCardProductId?: string;
  membershipPlanId?: string;
  packageId?: string;
  customerPackageId?: string;
  packageItemId?: string;
  productId?: string;
  amount?: number;
}

interface PaymentRow {
  key: string;
  method: PaymentMethod;
  amount: string;
  giftCardCode: string;
}

function money(minor: number): string {
  return (minor / 100).toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function newKey(): string {
  return Math.random().toString(36).slice(2);
}

type CheckoutResult = inferRouterOutputs<AppRouter>["orders"]["checkout"];

export default function PosPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const locations = api.locations.list.useQuery();
  const [locationId, setLocationId] = useState("");

  const permissions = org.data?.permissions ?? [];
  const canCheckout = permissions.includes("orders:checkout");
  const canManageDrawer = permissions.includes("cash_drawer:manage");

  const customers = api.customers.list.useQuery({});
  const services = api.services.list.useQuery();
  const giftCardProducts = api.giftCards.list.useQuery();
  const membershipPlans = api.memberships.list.useQuery();
  const packages = api.packages.list.useQuery();
  const retailProducts = api.products.list.useQuery();
  const taxRates = api.tax.list.useQuery();
  const coupons = api.coupons.list.useQuery(undefined, {
    enabled: permissions.includes("coupons:view"),
  });

  const [customerId, setCustomerId] = useState("");
  const customer = api.customers.get.useQuery({ customerId }, { enabled: !!customerId });

  const [cart, setCart] = useState<CartLine[]>([]);
  const [couponCode, setCouponCode] = useState("");
  const [tip, setTip] = useState(0);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [receipt, setReceipt] = useState<CheckoutResult | null>(null);

  const [addKind, setAddKind] = useState<LineKind>("SERVICE");
  const [addServiceId, setAddServiceId] = useState("");
  const [addGiftCardProductId, setAddGiftCardProductId] = useState("");
  const [addMembershipPlanId, setAddMembershipPlanId] = useState("");
  const [addPackageId, setAddPackageId] = useState("");
  const [addCustomerPackageId, setAddCustomerPackageId] = useState("");
  const [addPackageItemId, setAddPackageItemId] = useState("");
  const [addProductId, setAddProductId] = useState("");
  const [addAmount, setAddAmount] = useState(0);
  const [addQuantity, setAddQuantity] = useState(1);

  const drawer = api.cashDrawer.current.useQuery({ locationId }, { enabled: !!locationId });
  const [drawerDialogOpen, setDrawerDialogOpen] = useState<"open" | "close" | null>(null);
  const [openingFloat, setOpeningFloat] = useState(0);
  const [countedAmount, setCountedAmount] = useState(0);

  const openDrawer = api.cashDrawer.open.useMutation({
    onSuccess: () => {
      utils.cashDrawer.current.invalidate();
      setDrawerDialogOpen(null);
      setOpeningFloat(0);
    },
  });
  const closeDrawer = api.cashDrawer.close.useMutation({
    onSuccess: () => {
      utils.cashDrawer.current.invalidate();
      setDrawerDialogOpen(null);
    },
  });

  const activeCustomerPackages = (customer.data?.packages ?? []).filter(
    (p) => p.status === "ACTIVE",
  );
  const selectedPackageForRedemption = packages.data?.find(
    (p) => p.id === activeCustomerPackages.find((cp) => cp.id === addCustomerPackageId)?.packageId,
  );

  function resetAddForm() {
    setAddServiceId("");
    setAddGiftCardProductId("");
    setAddMembershipPlanId("");
    setAddPackageId("");
    setAddCustomerPackageId("");
    setAddPackageItemId("");
    setAddProductId("");
    setAddAmount(0);
    setAddQuantity(1);
  }

  function addLine() {
    if (addKind === "SERVICE" && addServiceId) {
      const service = services.data?.find((s) => s.id === addServiceId);
      if (!service) return;
      setCart((c) => [
        ...c,
        {
          key: newKey(),
          kind: "SERVICE",
          label: service.name,
          quantity: addQuantity,
          estimatedUnitPrice: service.priceMinor,
          serviceId: service.id,
        },
      ]);
    } else if (addKind === "GIFT_CARD_PRODUCT" && addGiftCardProductId) {
      const product = giftCardProducts.data?.find((p) => p.id === addGiftCardProductId);
      if (!product) return;
      setCart((c) => [
        ...c,
        {
          key: newKey(),
          kind: "GIFT_CARD_PRODUCT",
          label: product.name,
          quantity: addQuantity,
          estimatedUnitPrice: product.valueMinor,
          giftCardProductId: product.id,
        },
      ]);
    } else if (addKind === "MEMBERSHIP_PLAN" && addMembershipPlanId) {
      const plan = membershipPlans.data?.find((p) => p.id === addMembershipPlanId);
      if (!plan) return;
      setCart((c) => [
        ...c,
        {
          key: newKey(),
          kind: "MEMBERSHIP_PLAN",
          label: plan.name,
          quantity: 1,
          estimatedUnitPrice: plan.priceMinor,
          membershipPlanId: plan.id,
        },
      ]);
    } else if (addKind === "PACKAGE" && addPackageId) {
      const pkg = packages.data?.find((p) => p.id === addPackageId);
      if (!pkg) return;
      setCart((c) => [
        ...c,
        {
          key: newKey(),
          kind: "PACKAGE",
          label: pkg.name,
          quantity: addQuantity,
          estimatedUnitPrice: pkg.priceMinor,
          packageId: pkg.id,
        },
      ]);
    } else if (addKind === "PACKAGE_REDEMPTION" && addCustomerPackageId && addPackageItemId) {
      const item = selectedPackageForRedemption?.items.find((i) => i.id === addPackageItemId);
      if (!item) return;
      setCart((c) => [
        ...c,
        {
          key: newKey(),
          kind: "PACKAGE_REDEMPTION",
          label: `${item.service.name} (package redemption)`,
          quantity: 1,
          estimatedUnitPrice: 0,
          customerPackageId: addCustomerPackageId,
          packageItemId: addPackageItemId,
        },
      ]);
    } else if (addKind === "WALLET_TOPUP" && addAmount > 0) {
      setCart((c) => [
        ...c,
        {
          key: newKey(),
          kind: "WALLET_TOPUP",
          label: "Wallet top-up",
          quantity: 1,
          estimatedUnitPrice: Math.round(addAmount * 100),
          amount: addAmount,
        },
      ]);
    } else if (addKind === "PRODUCT" && addProductId) {
      const product = retailProducts.data?.find((p) => p.id === addProductId);
      const priceMinor = product?.priceMinor;
      if (!product || priceMinor === null || priceMinor === undefined) return;
      setCart((c) => [
        ...c,
        {
          key: newKey(),
          kind: "PRODUCT",
          label: product.name,
          quantity: addQuantity,
          estimatedUnitPrice: priceMinor,
          productId: product.id,
        },
      ]);
    }
    resetAddForm();
  }

  const estimate = useMemo(() => {
    const subtotal = cart.reduce((sum, l) => sum + l.estimatedUnitPrice * l.quantity, 0);
    const serviceSubtotal = cart
      .filter((l) => l.kind === "SERVICE")
      .reduce((sum, l) => sum + l.estimatedUnitPrice * l.quantity, 0);
    const activeMembership = customer.data?.memberships.find((m) => m.status === "ACTIVE");
    const membershipDiscount = activeMembership
      ? Math.round((serviceSubtotal * activeMembership.membershipPlan.discountBps) / 10000)
      : 0;
    const afterMembership = subtotal - membershipDiscount;
    const coupon = couponCode
      ? coupons.data?.find((c) => c.code === couponCode.toUpperCase())
      : undefined;
    const couponDiscount = coupon
      ? coupon.type === "PERCENT"
        ? Math.round((afterMembership * (coupon.valueBps ?? 0)) / 10000)
        : Math.min(coupon.amountMinor ?? 0, afterMembership)
      : 0;
    const discount = membershipDiscount + couponDiscount;
    const defaultTaxRate = taxRates.data?.find((r) => r.isDefault && r.isActive);
    const taxableEstimate = Math.max(0, subtotal - discount);
    const tax = defaultTaxRate ? Math.round((taxableEstimate * defaultTaxRate.rateBps) / 10000) : 0;
    const total = subtotal - discount + tax + tip * 100;
    return { subtotal, discount, tax, total };
  }, [cart, couponCode, coupons.data, customer.data, taxRates.data, tip]);

  const paymentsTotal = payments.reduce(
    (sum, p) => sum + Math.round((Number(p.amount) || 0) * 100),
    0,
  );

  const checkoutMutation = api.orders.checkout.useMutation({
    onSuccess: (order) => {
      setReceipt(order);
      setCart([]);
      setCouponCode("");
      setTip(0);
      setPayments([]);
      utils.orders.list.invalidate();
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Point of Sale"
        description="Build a cart, take payment, and close out the register."
      />

      <div className="flex flex-wrap items-center gap-3">
        <Select
          value={locationId}
          onValueChange={(v) => setLocationId(v as string)}
          items={locations.data?.map((l) => ({ label: l.name, value: l.id }))}
        >
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Location" />
          </SelectTrigger>
          <SelectContent>
            {locations.data?.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {locationId && (
          <>
            {drawer.data ? (
              <Badge variant="outline" className="gap-1.5">
                <Unlock className="size-3" />
                Drawer open · float {money(drawer.data.openingFloatMinor)}
              </Badge>
            ) : (
              <Badge variant="secondary" className="gap-1.5">
                <Lock className="size-3" />
                Drawer closed
              </Badge>
            )}
            {canManageDrawer &&
              (drawer.data ? (
                <Button variant="outline" size="sm" onClick={() => setDrawerDialogOpen("close")}>
                  Close drawer
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setDrawerDialogOpen("open")}>
                  Open drawer
                </Button>
              ))}
          </>
        )}
      </div>

      <Tabs defaultValue="checkout">
        <TabsList>
          <TabsTrigger value="checkout">Checkout</TabsTrigger>
          <TabsTrigger value="history">Sales History</TabsTrigger>
        </TabsList>

        <TabsContent value="checkout" className="flex flex-col gap-6">
          {!locationId ? (
            <EmptyState icon={ShoppingCart} title="Select a location to start a sale" />
          ) : (
            <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
              <div className="flex flex-col gap-4">
                <FormField id="pos-customer" label="Customer (optional)">
                  <Select
                    value={customerId}
                    onValueChange={(v) => setCustomerId(v as string)}
                    items={customers.data?.map((c) => ({ label: c.name, value: c.id }))}
                  >
                    <SelectTrigger id="pos-customer" className="w-full max-w-sm">
                      <SelectValue placeholder="Walk-in" />
                    </SelectTrigger>
                    <SelectContent>
                      {customers.data?.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>

                <Card>
                  <CardContent className="flex flex-col gap-3 pt-6">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <Select
                        value={addKind}
                        onValueChange={(v) => {
                          setAddKind(v as LineKind);
                          resetAddForm();
                        }}
                      >
                        <SelectTrigger id="pos-line-kind" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="SERVICE">Service</SelectItem>
                          <SelectItem value="GIFT_CARD_PRODUCT">Gift card</SelectItem>
                          <SelectItem value="MEMBERSHIP_PLAN">Membership</SelectItem>
                          <SelectItem value="PACKAGE">Package</SelectItem>
                          <SelectItem value="PACKAGE_REDEMPTION">Redeem package</SelectItem>
                          <SelectItem value="WALLET_TOPUP">Wallet top-up</SelectItem>
                          <SelectItem value="PRODUCT">Retail product</SelectItem>
                        </SelectContent>
                      </Select>

                      {addKind === "SERVICE" && (
                        <Select
                          value={addServiceId}
                          onValueChange={(v) => setAddServiceId(v as string)}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select a service" />
                          </SelectTrigger>
                          <SelectContent>
                            {services.data?.map((s) => (
                              <SelectItem key={s.id} value={s.id}>
                                {s.name} — {money(s.priceMinor)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {addKind === "GIFT_CARD_PRODUCT" && (
                        <Select
                          value={addGiftCardProductId}
                          onValueChange={(v) => setAddGiftCardProductId(v as string)}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select a denomination" />
                          </SelectTrigger>
                          <SelectContent>
                            {giftCardProducts.data?.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name} — {money(p.valueMinor)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {addKind === "MEMBERSHIP_PLAN" && (
                        <Select
                          value={addMembershipPlanId}
                          onValueChange={(v) => setAddMembershipPlanId(v as string)}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select a plan" />
                          </SelectTrigger>
                          <SelectContent>
                            {membershipPlans.data?.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name} — {money(p.priceMinor)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {addKind === "PACKAGE" && (
                        <Select
                          value={addPackageId}
                          onValueChange={(v) => setAddPackageId(v as string)}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select a package" />
                          </SelectTrigger>
                          <SelectContent>
                            {packages.data?.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name} — {money(p.priceMinor)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {addKind === "PACKAGE_REDEMPTION" && (
                        <>
                          <Select
                            value={addCustomerPackageId}
                            onValueChange={(v) => {
                              setAddCustomerPackageId(v as string);
                              setAddPackageItemId("");
                            }}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue
                                placeholder={
                                  customerId ? "Select a package" : "Select a customer first"
                                }
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {activeCustomerPackages.map((cp) => (
                                <SelectItem key={cp.id} value={cp.id}>
                                  {cp.package.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Select
                            value={addPackageItemId}
                            onValueChange={(v) => setAddPackageItemId(v as string)}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Select a service" />
                            </SelectTrigger>
                            <SelectContent>
                              {selectedPackageForRedemption?.items.map((item) => (
                                <SelectItem key={item.id} value={item.id}>
                                  {item.service.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </>
                      )}
                      {addKind === "WALLET_TOPUP" && (
                        <Input
                          type="number"
                          min={1}
                          step="0.01"
                          placeholder="Amount ($)"
                          value={addAmount || ""}
                          onChange={(e) => setAddAmount(Number(e.target.value))}
                        />
                      )}
                      {addKind === "PRODUCT" && (
                        <Select
                          value={addProductId}
                          onValueChange={(v) => setAddProductId(v as string)}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select a product" />
                          </SelectTrigger>
                          <SelectContent>
                            {retailProducts.data
                              ?.filter((p) => p.priceMinor !== null)
                              .map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name} — {money(p.priceMinor!)}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      )}
                      {(addKind === "SERVICE" ||
                        addKind === "GIFT_CARD_PRODUCT" ||
                        addKind === "PACKAGE" ||
                        addKind === "PRODUCT") && (
                        <Input
                          type="number"
                          min={1}
                          value={addQuantity}
                          onChange={(e) => setAddQuantity(Math.max(1, Number(e.target.value)))}
                        />
                      )}
                    </div>
                    <div>
                      <Button variant="outline" size="sm" onClick={addLine}>
                        <Plus className="size-3.5" />
                        Add to cart
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {cart.length === 0 ? (
                  <EmptyState icon={ShoppingCart} title="Cart is empty" />
                ) : (
                  <div className="flex flex-col gap-2">
                    {cart.map((line) => (
                      <div
                        key={line.key}
                        className="ring-border flex items-center justify-between gap-2 rounded-md px-3 py-2 ring-1"
                      >
                        <div>
                          <p className="text-sm font-medium">
                            {line.quantity > 1 ? `${line.quantity}× ` : ""}
                            {line.label}
                          </p>
                          <p className="text-muted-foreground text-xs">
                            {money(line.estimatedUnitPrice * line.quantity)}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setCart((c) => c.filter((l) => l.key !== line.key))}
                        >
                          <Trash2 className="text-muted-foreground size-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-4">
                <Card>
                  <CardContent className="flex flex-col gap-3 pt-6">
                    <FormField id="pos-coupon" label="Coupon code">
                      <Input
                        id="pos-coupon"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value)}
                      />
                    </FormField>
                    <FormField id="pos-tip" label="Tip ($)">
                      <Input
                        id="pos-tip"
                        type="number"
                        min={0}
                        step="0.01"
                        value={tip || ""}
                        onChange={(e) => setTip(Number(e.target.value))}
                      />
                    </FormField>

                    <div className="border-t pt-3 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Subtotal</span>
                        <span>{money(estimate.subtotal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Discount</span>
                        <span>-{money(estimate.discount)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Tax (est.)</span>
                        <span>{money(estimate.tax)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Tip</span>
                        <span>{money(tip * 100)}</span>
                      </div>
                      <div className="flex justify-between font-medium">
                        <span>Estimated total</span>
                        <span>{money(estimate.total)}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="flex flex-col gap-3 pt-6">
                    <p className="text-sm font-medium">Payments</p>
                    {payments.map((p) => (
                      <div key={p.key} className="flex items-center gap-2">
                        <Select
                          value={p.method}
                          onValueChange={(v) =>
                            setPayments((rows) =>
                              rows.map((r) =>
                                r.key === p.key ? { ...r, method: v as PaymentMethod } : r,
                              ),
                            )
                          }
                        >
                          <SelectTrigger className="w-28">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="CASH">Cash</SelectItem>
                            <SelectItem value="CARD">Card</SelectItem>
                            <SelectItem value="WALLET">Wallet</SelectItem>
                            <SelectItem value="GIFT_CARD">Gift card</SelectItem>
                          </SelectContent>
                        </Select>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          className="w-24"
                          value={p.amount}
                          onChange={(e) =>
                            setPayments((rows) =>
                              rows.map((r) =>
                                r.key === p.key ? { ...r, amount: e.target.value } : r,
                              ),
                            )
                          }
                        />
                        {p.method === "GIFT_CARD" && (
                          <Input
                            placeholder="Code"
                            className="w-28"
                            value={p.giftCardCode}
                            onChange={(e) =>
                              setPayments((rows) =>
                                rows.map((r) =>
                                  r.key === p.key ? { ...r, giftCardCode: e.target.value } : r,
                                ),
                              )
                            }
                          />
                        )}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setPayments((rows) => rows.filter((r) => r.key !== p.key))}
                        >
                          <Trash2 className="text-muted-foreground size-3.5" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setPayments((rows) => [
                          ...rows,
                          {
                            key: newKey(),
                            method: "CASH",
                            amount: (estimate.total / 100).toFixed(2),
                            giftCardCode: "",
                          },
                        ])
                      }
                    >
                      <Plus className="size-3.5" />
                      Add payment
                    </Button>
                    <p className="text-muted-foreground text-xs">
                      Payments total {money(paymentsTotal)} — must match the order total shown after
                      checkout.
                    </p>

                    {checkoutMutation.error && (
                      <Alert variant="destructive">
                        <AlertDescription>
                          {getErrorMessage(checkoutMutation.error)}
                        </AlertDescription>
                      </Alert>
                    )}

                    <Button
                      disabled={
                        !canCheckout ||
                        cart.length === 0 ||
                        payments.length === 0 ||
                        checkoutMutation.isPending
                      }
                      onClick={() =>
                        checkoutMutation.mutate({
                          locationId,
                          customerId: customerId || undefined,
                          lines: cart.map((l) => ({
                            kind: l.kind,
                            serviceId: l.serviceId,
                            giftCardProductId: l.giftCardProductId,
                            membershipPlanId: l.membershipPlanId,
                            packageId: l.packageId,
                            customerPackageId: l.customerPackageId,
                            packageItemId: l.packageItemId,
                            productId: l.productId,
                            quantity: l.quantity,
                            amount: l.amount,
                          })),
                          couponCode: couponCode || undefined,
                          tipMinor: Math.round(tip * 100),
                          payments: payments.map((p) => ({
                            method: p.method,
                            amountMinor: Math.round((Number(p.amount) || 0) * 100),
                            giftCardCode: p.giftCardCode || undefined,
                          })),
                        })
                      }
                    >
                      {checkoutMutation.isPending ? "Processing…" : "Complete sale"}
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="history">
          {locationId && <SalesHistory locationId={locationId} />}
        </TabsContent>
      </Tabs>

      <Dialog open={!!receipt} onOpenChange={(open) => !open && setReceipt(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Receipt</DialogTitle>
          </DialogHeader>
          {receipt && (
            <div className="flex flex-col gap-2 text-sm">
              {receipt.lines.map((l) => (
                <div key={l.id} className="flex justify-between">
                  <span>
                    {l.quantity > 1 ? `${l.quantity}× ` : ""}
                    {l.description}
                  </span>
                  <span>{money(l.totalMinor)}</span>
                </div>
              ))}
              <div className="border-t pt-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{money(receipt.subtotalMinor)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Discount</span>
                  <span>-{money(receipt.discountMinor)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax</span>
                  <span>{money(receipt.taxMinor)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tip</span>
                  <span>{money(receipt.tipMinor)}</span>
                </div>
                <div className="flex justify-between font-medium">
                  <span>Total</span>
                  <span>{money(receipt.totalMinor)}</span>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setReceipt(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={drawerDialogOpen === "open"}
        onOpenChange={(open) => !open && setDrawerDialogOpen(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Open cash drawer</DialogTitle>
          </DialogHeader>
          <FormField id="opening-float" label="Opening float ($)">
            <Input
              id="opening-float"
              type="number"
              min={0}
              step="0.01"
              value={openingFloat}
              onChange={(e) => setOpeningFloat(Number(e.target.value))}
            />
          </FormField>
          {openDrawer.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(openDrawer.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              disabled={openDrawer.isPending}
              onClick={() => openDrawer.mutate({ locationId, openingFloat })}
            >
              {openDrawer.isPending ? "Opening…" : "Open drawer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={drawerDialogOpen === "close"}
        onOpenChange={(open) => !open && setDrawerDialogOpen(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Close cash drawer</DialogTitle>
          </DialogHeader>
          <FormField id="counted-amount" label="Counted cash ($)">
            <Input
              id="counted-amount"
              type="number"
              min={0}
              step="0.01"
              value={countedAmount}
              onChange={(e) => setCountedAmount(Number(e.target.value))}
            />
          </FormField>
          {closeDrawer.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(closeDrawer.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              disabled={closeDrawer.isPending}
              onClick={() =>
                drawer.data && closeDrawer.mutate({ sessionId: drawer.data.id, countedAmount })
              }
            >
              {closeDrawer.isPending ? "Closing…" : "Close drawer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
