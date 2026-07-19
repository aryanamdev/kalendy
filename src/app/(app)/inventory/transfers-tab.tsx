"use client";

import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface LocationOption {
  id: string;
  name: string;
}

export function TransfersTab({
  locationId,
  locations,
}: {
  locationId: string;
  locations: LocationOption[];
}) {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("inventory:manage") ?? false;
  const products = api.products.list.useQuery();
  const transfers = api.stockTransfers.list.useQuery({ locationId });

  const [productId, setProductId] = useState("");
  const [toLocationId, setToLocationId] = useState("");
  const [quantity, setQuantity] = useState(1);

  const create = api.stockTransfers.create.useMutation({
    onSuccess: () => {
      utils.stockTransfers.list.invalidate();
      utils.productStock.invalidate();
      setProductId("");
      setToLocationId("");
      setQuantity(1);
    },
  });

  const otherLocations = locations.filter((l) => l.id !== locationId);

  return (
    <div className="flex flex-col gap-6 pt-4">
      {canManage && (
        <Card className="max-w-2xl">
          <CardContent className="flex flex-col gap-3 pt-6">
            <p className="text-sm font-medium">Transfer from this location</p>
            <div className="grid grid-cols-3 gap-3">
              <Select value={productId} onValueChange={(v) => setProductId(v as string)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Product" />
                </SelectTrigger>
                <SelectContent>
                  {products.data?.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={toLocationId} onValueChange={(v) => setToLocationId(v as string)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="To location" />
                </SelectTrigger>
                <SelectContent>
                  {otherLocations.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
              />
            </div>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <div>
              <Button
                disabled={!productId || !toLocationId || quantity < 1 || create.isPending}
                onClick={() =>
                  create.mutate({ productId, fromLocationId: locationId, toLocationId, quantity })
                }
              >
                {create.isPending ? "Transferring…" : "Transfer"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {transfers.isLoading ? (
        <Skeleton className="h-40 w-full max-w-2xl" />
      ) : transfers.data?.length === 0 ? (
        <EmptyState icon={ArrowRightLeft} title="No transfers yet" />
      ) : (
        <div className="flex max-w-2xl flex-col gap-2">
          {transfers.data?.map((t) => (
            <Card key={t.id}>
              <CardContent className="flex items-center justify-between gap-2 py-3 text-sm">
                <span>
                  {t.quantity}× {t.product.name}: {t.fromLocation.name} → {t.toLocation.name}
                </span>
                <span className="text-muted-foreground text-xs">
                  {new Date(t.createdAt).toLocaleDateString()}
                </span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
