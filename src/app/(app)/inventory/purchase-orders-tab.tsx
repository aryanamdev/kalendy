"use client";

import { useState } from "react";
import { Plus, Trash2, ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface DraftLine {
  productId: string;
  quantityOrdered: number;
  unitCost: number;
}

const STATUS_VARIANT: Record<string, "outline" | "secondary" | "destructive"> = {
  DRAFT: "secondary",
  ORDERED: "outline",
  RECEIVED: "outline",
  CANCELLED: "destructive",
};

export function PurchaseOrdersTab({ locationId }: { locationId: string }) {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("purchase_orders:manage") ?? false;
  const vendors = api.vendors.list.useQuery();
  const products = api.products.list.useQuery();
  const orders = api.purchaseOrders.list.useQuery({ locationId });

  const [createOpen, setCreateOpen] = useState(false);
  const [vendorId, setVendorId] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [pendingProductId, setPendingProductId] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [receiveQuantities, setReceiveQuantities] = useState<Record<string, number>>({});

  const productById = new Map((products.data ?? []).map((p) => [p.id, p]));
  const selected = orders.data?.find((o) => o.id === selectedId);

  const invalidateAll = () => {
    utils.purchaseOrders.list.invalidate();
    utils.productStock.invalidate();
  };

  const create = api.purchaseOrders.create.useMutation({
    onSuccess: () => {
      invalidateAll();
      setCreateOpen(false);
      setVendorId("");
      setLines([]);
    },
  });
  const markOrdered = api.purchaseOrders.markOrdered.useMutation({ onSuccess: invalidateAll });
  const cancel = api.purchaseOrders.cancel.useMutation({ onSuccess: invalidateAll });
  const receive = api.purchaseOrders.receive.useMutation({
    onSuccess: () => {
      invalidateAll();
      setReceiveQuantities({});
    },
  });

  return (
    <div className="flex flex-col gap-4 pt-4">
      {canManage && (
        <div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" />
            New purchase order
          </Button>
        </div>
      )}

      {orders.isLoading ? (
        <Skeleton className="h-40 w-full max-w-2xl" />
      ) : orders.data?.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No purchase orders yet" />
      ) : (
        <div className="flex max-w-2xl flex-col gap-2">
          {orders.data?.map((po) => (
            <Card
              key={po.id}
              className="hover:bg-muted/50 cursor-pointer transition-colors"
              onClick={() => setSelectedId(po.id)}
            >
              <CardContent className="flex items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-sm font-medium">{po.vendor.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {po.lines.length} line{po.lines.length === 1 ? "" : "s"} ·{" "}
                    {new Date(po.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <Badge variant={STATUS_VARIANT[po.status] ?? "outline"}>{po.status}</Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New purchase order</DialogTitle>
          </DialogHeader>
          <form
            className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ locationId, vendorId, lines });
            }}
          >
            <FormField id="po-vendor" label="Vendor">
              <Select value={vendorId} onValueChange={(v) => setVendorId(v as string)}>
                <SelectTrigger id="po-vendor" className="w-full">
                  <SelectValue placeholder="Select a vendor" />
                </SelectTrigger>
                <SelectContent>
                  {vendors.data?.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Line items</span>
              {lines.map((line, i) => (
                <div key={line.productId} className="flex items-center gap-2 text-sm">
                  <span className="flex-1">{productById.get(line.productId)?.name}</span>
                  <Input
                    type="number"
                    min={1}
                    className="w-20"
                    aria-label="Quantity ordered"
                    value={line.quantityOrdered}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, idx) =>
                          idx === i ? { ...l, quantityOrdered: Number(e.target.value) } : l,
                        ),
                      )
                    }
                  />
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    className="w-24"
                    aria-label="Unit cost"
                    value={line.unitCost}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, idx) =>
                          idx === i ? { ...l, unitCost: Number(e.target.value) } : l,
                        ),
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    <Trash2 className="size-3.5" />
                    <span className="sr-only">Remove</span>
                  </Button>
                </div>
              ))}
              <div className="flex items-end gap-2">
                <Select
                  value={pendingProductId}
                  onValueChange={(v) => setPendingProductId(v as string)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Add a product" />
                  </SelectTrigger>
                  <SelectContent>
                    {products.data
                      ?.filter((p) => !lines.some((l) => l.productId === p.id))
                      .map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  disabled={!pendingProductId}
                  onClick={() => {
                    const product = productById.get(pendingProductId);
                    setLines((prev) => [
                      ...prev,
                      {
                        productId: pendingProductId,
                        quantityOrdered: 1,
                        unitCost: (product?.costMinor ?? 0) / 100,
                      },
                    ]);
                    setPendingProductId("");
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending || !vendorId || lines.length === 0}>
                {create.isPending ? "Creating…" : "Create purchase order"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selectedId} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{selected?.vendor.name}</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="flex flex-col gap-4">
              <Badge variant={STATUS_VARIANT[selected.status] ?? "outline"} className="w-fit">
                {selected.status}
              </Badge>

              <div className="flex flex-col gap-2 text-sm">
                {selected.lines.map((line) => (
                  <div key={line.id} className="flex items-center justify-between gap-2">
                    <span>
                      {line.product.name} — {line.quantityReceived}/{line.quantityOrdered} received
                    </span>
                    {canManage &&
                      selected.status !== "RECEIVED" &&
                      selected.status !== "CANCELLED" && (
                        <Input
                          type="number"
                          min={0}
                          max={line.quantityOrdered - line.quantityReceived}
                          className="w-20"
                          placeholder="Qty"
                          value={receiveQuantities[line.id] ?? ""}
                          onChange={(e) =>
                            setReceiveQuantities((prev) => ({
                              ...prev,
                              [line.id]: Number(e.target.value),
                            }))
                          }
                        />
                      )}
                  </div>
                ))}
              </div>

              {receive.error && (
                <Alert variant="destructive">
                  <AlertDescription>{getErrorMessage(receive.error)}</AlertDescription>
                </Alert>
              )}

              {canManage && (
                <div className="flex flex-wrap gap-2">
                  {selected.status === "DRAFT" && (
                    <Button
                      variant="outline"
                      disabled={markOrdered.isPending}
                      onClick={() => markOrdered.mutate({ purchaseOrderId: selected.id })}
                    >
                      Mark as ordered
                    </Button>
                  )}
                  {(selected.status === "DRAFT" || selected.status === "ORDERED") && (
                    <>
                      <Button
                        disabled={
                          receive.isPending || Object.values(receiveQuantities).every((v) => !v)
                        }
                        onClick={() =>
                          receive.mutate({
                            purchaseOrderId: selected.id,
                            lines: Object.entries(receiveQuantities)
                              .filter(([, qty]) => qty > 0)
                              .map(([lineId, qty]) => ({ lineId, quantityReceived: qty })),
                          })
                        }
                      >
                        {receive.isPending ? "Receiving…" : "Receive"}
                      </Button>
                      <Button
                        variant="ghost"
                        className="text-destructive"
                        disabled={cancel.isPending}
                        onClick={() => cancel.mutate({ purchaseOrderId: selected.id })}
                      >
                        Cancel order
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedId(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
