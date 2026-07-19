"use client";

import { useState } from "react";
import { Plus, PackagePlus } from "lucide-react";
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

export default function AddOnsSettingsPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const addOns = api.addons.list.useQuery();
  const canManage = org.data?.permissions.includes("addons:manage") ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  const [durationMinutes, setDurationMinutes] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const create = api.addons.create.useMutation({
    onSuccess: async () => {
      await utils.addons.list.invalidate();
      setDialogOpen(false);
      setName("");
      setPrice(0);
      setDurationMinutes(0);
    },
  });
  const deleteAddOn = api.addons.delete.useMutation({
    onSuccess: () => {
      utils.addons.list.invalidate();
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Add-ons"
        description="Extras staff can attach to a booking."
        action={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-3.5" />
              Add add-on
            </Button>
          ) : undefined
        }
      />

      {addOns.isLoading ? (
        <Skeleton className="h-40 w-full max-w-lg" />
      ) : addOns.data?.length === 0 ? (
        <EmptyState
          icon={PackagePlus}
          title="No add-ons yet"
          action={
            canManage ? <Button onClick={() => setDialogOpen(true)}>Add add-on</Button> : undefined
          }
        />
      ) : (
        <Table className="max-w-lg">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Extra time</TableHead>
              <TableHead>Status</TableHead>
              {canManage && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {addOns.data?.map((addOn) => (
              <TableRow key={addOn.id}>
                <TableCell>{addOn.name}</TableCell>
                <TableCell>${(addOn.priceMinor / 100).toFixed(2)}</TableCell>
                <TableCell>{addOn.durationMinutes} min</TableCell>
                <TableCell>
                  <Badge variant={addOn.status === "ACTIVE" ? "outline" : "secondary"}>
                    {addOn.status === "ACTIVE" ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleteTarget(addOn.id)}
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
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add an add-on</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ name, price, durationMinutes });
            }}
          >
            <FormField id="addon-name" label="Name">
              <Input
                id="addon-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField id="addon-price" label="Price">
              <Input
                id="addon-price"
                type="number"
                min={0}
                step="0.01"
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                required
              />
            </FormField>
            <FormField id="addon-duration" label="Extra minutes (optional)">
              <Input
                id="addon-duration"
                type="number"
                min={0}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
            </FormField>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add add-on"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this add-on?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be unlinked from every service it&apos;s attached to.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteAddOn.isPending}
              onClick={() => deleteTarget && deleteAddOn.mutate({ addOnId: deleteTarget })}
            >
              {deleteAddOn.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
