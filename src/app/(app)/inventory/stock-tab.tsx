"use client";

import { useState } from "react";
import { Boxes } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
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

export function StockTab({ locationId }: { locationId: string }) {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("inventory:manage") ?? false;

  const stock = api.productStock.list.useQuery({ locationId });
  const lowStock = api.productStock.lowStock.useQuery({ locationId });
  const expiring = api.productStock.expiringSoon.useQuery({ locationId, withinDays: 30 });
  const forecast = api.productStock.forecast.useQuery({ locationId });

  const lowStockIds = new Set((lowStock.data ?? []).map((s) => s.product.id));
  const forecastByProduct = new Map((forecast.data ?? []).map((f) => [f.product.id, f]));

  const [adjustTarget, setAdjustTarget] = useState<{ productId: string; name: string } | null>(
    null,
  );
  const [delta, setDelta] = useState(0);
  const [reason, setReason] = useState("");

  const adjust = api.productStock.adjust.useMutation({
    onSuccess: () => {
      utils.productStock.invalidate();
      setAdjustTarget(null);
      setDelta(0);
      setReason("");
    },
  });

  if (stock.isLoading) return <Skeleton className="h-64 w-full max-w-4xl" />;
  if (stock.data?.length === 0) return <EmptyState icon={Boxes} title="No products yet" />;

  return (
    <div className="flex flex-col gap-6 pt-4">
      {(lowStock.data?.length ?? 0) > 0 && (
        <Alert variant="destructive">
          <AlertDescription>
            {lowStock.data!.length} product{lowStock.data!.length === 1 ? "" : "s"} below reorder
            threshold.
          </AlertDescription>
        </Alert>
      )}

      <Table className="max-w-4xl">
        <TableHeader>
          <TableRow>
            <TableHead>Product</TableHead>
            <TableHead>On hand</TableHead>
            <TableHead>Reorder at</TableHead>
            <TableHead>Days remaining (est.)</TableHead>
            {canManage && <TableHead className="text-right">Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {stock.data?.map((row) => {
            const daysRemaining = forecastByProduct.get(row.product.id)?.daysRemaining;
            return (
              <TableRow key={row.product.id}>
                <TableCell>{row.product.name}</TableCell>
                <TableCell>
                  <span
                    className={
                      lowStockIds.has(row.product.id) ? "text-destructive font-medium" : ""
                    }
                  >
                    {row.quantityOnHand}
                  </span>
                  {lowStockIds.has(row.product.id) && (
                    <Badge variant="destructive" className="ml-2">
                      Low
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {row.product.reorderThreshold}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {daysRemaining === null || daysRemaining === undefined
                    ? "—"
                    : Math.round(daysRemaining)}
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setAdjustTarget({ productId: row.product.id, name: row.product.name })
                      }
                    >
                      Adjust
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {(expiring.data?.length ?? 0) > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Expiring within 30 days</h3>
          <Table className="max-w-2xl">
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Quantity received</TableHead>
                <TableHead>Expires</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expiring.data?.map((movement) => (
                <TableRow key={movement.id}>
                  <TableCell>{movement.product.name}</TableCell>
                  <TableCell>{movement.quantityDelta}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {movement.expiresAt && new Date(movement.expiresAt).toLocaleDateString()}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!adjustTarget} onOpenChange={(open) => !open && setAdjustTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Adjust stock — {adjustTarget?.name}</DialogTitle>
          </DialogHeader>
          <FormField id="adjust-delta" label="Adjustment (use a negative number to subtract)">
            <Input
              id="adjust-delta"
              type="number"
              value={delta}
              onChange={(e) => setDelta(Number(e.target.value))}
            />
          </FormField>
          <FormField id="adjust-reason" label="Reason">
            <Input
              id="adjust-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </FormField>
          {adjust.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(adjust.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              disabled={!delta || !reason || adjust.isPending}
              onClick={() =>
                adjustTarget &&
                adjust.mutate({
                  productId: adjustTarget.productId,
                  locationId,
                  quantityDelta: delta,
                  reason,
                })
              }
            >
              {adjust.isPending ? "Saving…" : "Save adjustment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
