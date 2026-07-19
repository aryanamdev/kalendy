"use client";

import { useState } from "react";
import { Plus, Trash2, Box } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface DraftItem {
  serviceId: string;
  quantity: number;
}

export default function PackagesPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const packages = api.packages.list.useQuery();
  const services = api.services.list.useQuery();
  const canManage = org.data?.permissions.includes("packages:manage") ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState(0);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [pendingServiceId, setPendingServiceId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const create = api.packages.create.useMutation({
    onSuccess: async () => {
      await utils.packages.list.invalidate();
      setDialogOpen(false);
      setName("");
      setDescription("");
      setPrice(0);
      setItems([]);
    },
  });
  const deletePackage = api.packages.delete.useMutation({
    onSuccess: () => {
      utils.packages.list.invalidate();
      setDeleteTarget(null);
    },
  });

  const serviceById = new Map((services.data ?? []).map((s) => [s.id, s]));
  const availableServices = (services.data ?? []).filter(
    (s) => !items.some((i) => i.serviceId === s.id),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Packages"
        description="Bundle services at a discounted, upfront price."
        action={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-3.5" />
              Add package
            </Button>
          ) : undefined
        }
      />

      {packages.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : packages.data?.length === 0 ? (
        <EmptyState
          icon={Box}
          title="No packages yet"
          action={
            canManage ? <Button onClick={() => setDialogOpen(true)}>Add package</Button> : undefined
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {packages.data?.map((pkg) => (
            <Card key={pkg.id}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>{pkg.name}</CardTitle>
                  <Badge variant={pkg.status === "ACTIVE" ? "outline" : "secondary"}>
                    {pkg.status === "ACTIVE" ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <CardDescription>${(pkg.priceMinor / 100).toFixed(2)}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <ul className="text-muted-foreground text-sm">
                  {pkg.items.map((item) => (
                    <li key={item.id}>
                      {item.quantity}× {item.service.name}
                    </li>
                  ))}
                </ul>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive w-fit"
                    onClick={() => setDeleteTarget(pkg.id)}
                  >
                    Delete
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a package</DialogTitle>
          </DialogHeader>
          <form
            className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ name, description: description || undefined, price, items });
            }}
          >
            <FormField id="package-name" label="Name">
              <Input
                id="package-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField id="package-description" label="Description (optional)">
              <Textarea
                id="package-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </FormField>
            <FormField id="package-price" label="Bundle price">
              <Input
                id="package-price"
                type="number"
                min={0}
                step="0.01"
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                required
              />
            </FormField>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Included services</span>
              {items.map((item) => (
                <div
                  key={item.serviceId}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span>
                    {item.quantity}× {serviceById.get(item.serviceId)?.name}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() =>
                      setItems((prev) => prev.filter((i) => i.serviceId !== item.serviceId))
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
                    setItems((prev) => [...prev, { serviceId: pendingServiceId, quantity: 1 }]);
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
              <Button type="submit" disabled={create.isPending || items.length === 0}>
                {create.isPending ? "Adding…" : "Add package"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this package?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deletePackage.isPending}
              onClick={() => deleteTarget && deletePackage.mutate({ packageId: deleteTarget })}
            >
              {deletePackage.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
