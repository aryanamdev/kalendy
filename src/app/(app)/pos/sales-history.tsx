"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { FormField } from "@/components/layout/form-field";
import { EmptyState } from "@/components/layout/empty-state";
import { Receipt } from "lucide-react";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

function money(minor: number): string {
  return (minor / 100).toLocaleString(undefined, { style: "currency", currency: "USD" });
}

const STATUS_VARIANT: Record<string, "outline" | "secondary" | "destructive"> = {
  COMPLETED: "outline",
  PARTIALLY_REFUNDED: "secondary",
  REFUNDED: "destructive",
};

export function SalesHistory({ locationId }: { locationId: string }) {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const canRefund = org.data?.permissions.includes("orders:refund") ?? false;
  const orders = api.orders.list.useQuery({ locationId });
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [refundPaymentId, setRefundPaymentId] = useState<string | null>(null);
  const [refundAmount, setRefundAmount] = useState(0);

  const selectedOrder = orders.data?.find((o) => o.id === selectedOrderId);

  const refund = api.orders.refundPayment.useMutation({
    onSuccess: () => {
      utils.orders.list.invalidate();
      setRefundPaymentId(null);
      setRefundAmount(0);
    },
  });

  if (orders.isLoading) return <Skeleton className="h-64 w-full" />;
  if (orders.data?.length === 0) return <EmptyState icon={Receipt} title="No sales yet" />;

  return (
    <div className="flex flex-col gap-2">
      {orders.data?.map((order) => (
        <Card
          key={order.id}
          className="hover:bg-muted/50 cursor-pointer transition-colors"
          onClick={() => setSelectedOrderId(order.id)}
        >
          <CardContent className="flex items-center justify-between gap-2 py-3">
            <div>
              <p className="text-sm font-medium">{order.customer?.name ?? "Walk-in"}</p>
              <p className="text-muted-foreground text-xs">
                {new Date(order.createdAt).toLocaleString([], {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}{" "}
                · {order.lines.length} item{order.lines.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">{money(order.totalMinor)}</span>
              <Badge variant={STATUS_VARIANT[order.status] ?? "outline"}>{order.status}</Badge>
            </div>
          </CardContent>
        </Card>
      ))}

      <Dialog open={!!selectedOrderId} onOpenChange={(open) => !open && setSelectedOrderId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Order receipt</DialogTitle>
          </DialogHeader>
          {selectedOrder && (
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex flex-col gap-1">
                {selectedOrder.lines.map((l) => (
                  <div key={l.id} className="flex justify-between">
                    <span>
                      {l.quantity > 1 ? `${l.quantity}× ` : ""}
                      {l.description}
                    </span>
                    <span>{money(l.totalMinor)}</span>
                  </div>
                ))}
              </div>
              <div className="border-t pt-2">
                <div className="flex justify-between font-medium">
                  <span>Total</span>
                  <span>{money(selectedOrder.totalMinor)}</span>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-xs font-medium">Payments</p>
                {selectedOrder.payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2">
                    <span>
                      {p.method} — {money(p.amountMinor)}
                      {p.refundedMinor > 0 && (
                        <span className="text-muted-foreground">
                          {" "}
                          ({money(p.refundedMinor)} refunded)
                        </span>
                      )}
                    </span>
                    {canRefund && p.refundedMinor < p.amountMinor && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setRefundPaymentId(p.id);
                          setRefundAmount((p.amountMinor - p.refundedMinor) / 100);
                        }}
                      >
                        Refund
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedOrderId(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!refundPaymentId} onOpenChange={(open) => !open && setRefundPaymentId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Refund payment</DialogTitle>
          </DialogHeader>
          <FormField id="refund-amount" label="Amount ($)">
            <Input
              id="refund-amount"
              type="number"
              min={0}
              step="0.01"
              value={refundAmount}
              onChange={(e) => setRefundAmount(Number(e.target.value))}
            />
          </FormField>
          {refund.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(refund.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              variant="destructive"
              disabled={refund.isPending}
              onClick={() =>
                refundPaymentId &&
                refund.mutate({
                  paymentId: refundPaymentId,
                  amountMinor: Math.round(refundAmount * 100),
                })
              }
            >
              {refund.isPending ? "Refunding…" : "Refund"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
