"use client";

import { useState } from "react";
import { Plus, Trash2, Package as PackageIcon } from "lucide-react";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface DraftConsumption {
  serviceId: string;
  quantityPerService: number;
}

export function ProductsTab() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const products = api.products.list.useQuery();
  const services = api.services.list.useQuery();
  const canManage = org.data?.permissions.includes("inventory:manage") ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [cost, setCost] = useState(0);
  const [price, setPrice] = useState<number | "">("");
  const [reorderThreshold, setReorderThreshold] = useState(0);
  const [consumption, setConsumption] = useState<DraftConsumption[]>([]);
  const [pendingServiceId, setPendingServiceId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const create = api.products.create.useMutation({
    onSuccess: async () => {
      await utils.products.list.invalidate();
      setDialogOpen(false);
      setName("");
      setSku("");
      setBarcode("");
      setCost(0);
      setPrice("");
      setReorderThreshold(0);
      setConsumption([]);
    },
  });
  const deleteProduct = api.products.delete.useMutation({
    onSuccess: () => {
      utils.products.list.invalidate();
      setDeleteTarget(null);
    },
  });

  const serviceById = new Map((services.data ?? []).map((s) => [s.id, s]));
  const availableServices = (services.data ?? []).filter(
    (s) => !consumption.some((c) => c.serviceId === s.id),
  );

  return (
    <div className="flex flex-col gap-4 pt-4">
      {canManage && (
        <div>
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="size-3.5" />
            Add product
          </Button>
        </div>
      )}

      {products.isLoading ? (
        <Skeleton className="h-40 w-full max-w-3xl" />
      ) : products.data?.length === 0 ? (
        <EmptyState icon={PackageIcon} title="No products yet" />
      ) : (
        <Table className="max-w-3xl">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Cost</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Used by</TableHead>
              <TableHead>Status</TableHead>
              {canManage && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.data?.map((product) => (
              <TableRow key={product.id}>
                <TableCell>{product.name}</TableCell>
                <TableCell className="font-mono text-xs">{product.sku}</TableCell>
                <TableCell>${(product.costMinor / 100).toFixed(2)}</TableCell>
                <TableCell>
                  {product.priceMinor !== null ? `$${(product.priceMinor / 100).toFixed(2)}` : "—"}
                </TableCell>
                <TableCell className="text-muted-foreground text-xs">
                  {product.consumptionLinks.length > 0
                    ? product.consumptionLinks.map((c) => c.service.name).join(", ")
                    : "—"}
                </TableCell>
                <TableCell>
                  <Badge variant={product.status === "ACTIVE" ? "outline" : "secondary"}>
                    {product.status}
                  </Badge>
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleteTarget(product.id)}
                    >
                      Delete
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a product</DialogTitle>
          </DialogHeader>
          <form
            className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({
                name,
                sku,
                barcode: barcode || undefined,
                cost,
                price: price === "" ? undefined : price,
                reorderThreshold,
                consumption,
              });
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              <FormField id="product-name" label="Name">
                <Input
                  id="product-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </FormField>
              <FormField id="product-sku" label="SKU">
                <Input
                  id="product-sku"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  required
                />
              </FormField>
            </div>
            <FormField id="product-barcode" label="Barcode (optional)">
              <Input
                id="product-barcode"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
              />
            </FormField>
            <div className="grid grid-cols-3 gap-4">
              <FormField id="product-cost" label="Cost">
                <Input
                  id="product-cost"
                  type="number"
                  min={0}
                  step="0.01"
                  value={cost}
                  onChange={(e) => setCost(Number(e.target.value))}
                  required
                />
              </FormField>
              <FormField id="product-price" label="Retail price">
                <Input
                  id="product-price"
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Not sold"
                  value={price}
                  onChange={(e) => setPrice(e.target.value === "" ? "" : Number(e.target.value))}
                />
              </FormField>
              <FormField id="product-reorder" label="Reorder at">
                <Input
                  id="product-reorder"
                  type="number"
                  min={0}
                  value={reorderThreshold}
                  onChange={(e) => setReorderThreshold(Number(e.target.value))}
                />
              </FormField>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Consumed by services (optional)</span>
              {consumption.map((c) => (
                <div key={c.serviceId} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {c.quantityPerService}× per {serviceById.get(c.serviceId)?.name}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() =>
                      setConsumption((prev) => prev.filter((i) => i.serviceId !== c.serviceId))
                    }
                  >
                    <Trash2 className="size-3.5" />
                    <span className="sr-only">Remove</span>
                  </Button>
                </div>
              ))}
              <div className="flex items-end gap-2">
                <Select
                  value={pendingServiceId}
                  onValueChange={(v) => setPendingServiceId(v as string)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Add a service" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableServices.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  disabled={!pendingServiceId}
                  onClick={() => {
                    setConsumption((prev) => [
                      ...prev,
                      { serviceId: pendingServiceId, quantityPerService: 1 },
                    ]);
                    setPendingServiceId("");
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
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add product"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this product?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteProduct.isPending}
              onClick={() => deleteTarget && deleteProduct.mutate({ productId: deleteTarget })}
            >
              {deleteProduct.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
