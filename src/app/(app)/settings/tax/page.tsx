"use client";

import { useState } from "react";
import { Plus, Percent, Star } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export default function TaxSettingsPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const taxRates = api.tax.list.useQuery();
  const canManage = org.data?.permissions.includes("tax:manage") ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [ratePercent, setRatePercent] = useState(0);
  const [isDefault, setIsDefault] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const create = api.tax.create.useMutation({
    onSuccess: async () => {
      await utils.tax.list.invalidate();
      setDialogOpen(false);
      setName("");
      setRatePercent(0);
      setIsDefault(false);
    },
  });
  const update = api.tax.update.useMutation({
    onSuccess: () => utils.tax.list.invalidate(),
  });
  const deleteRate = api.tax.delete.useMutation({
    onSuccess: () => {
      utils.tax.list.invalidate();
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Tax"
        description="Rates applied to services and products."
        action={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-3.5" />
              Add tax rate
            </Button>
          ) : undefined
        }
      />

      {taxRates.isLoading ? (
        <Skeleton className="h-40 w-full max-w-lg" />
      ) : taxRates.data?.length === 0 ? (
        <EmptyState
          icon={Percent}
          title="No tax rates configured"
          action={
            canManage ? (
              <Button onClick={() => setDialogOpen(true)}>Add tax rate</Button>
            ) : undefined
          }
        />
      ) : (
        <Table className="max-w-lg">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Rate</TableHead>
              <TableHead>Status</TableHead>
              {canManage && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {taxRates.data?.map((rate) => (
              <TableRow key={rate.id}>
                <TableCell className="flex items-center gap-1.5">
                  {rate.name}
                  {rate.isDefault && (
                    <Badge variant="secondary" className="gap-1">
                      <Star className="size-3" /> Default
                    </Badge>
                  )}
                </TableCell>
                <TableCell>{(rate.rateBps / 100).toFixed(2)}%</TableCell>
                <TableCell>
                  <Badge variant={rate.isActive ? "outline" : "secondary"}>
                    {rate.isActive ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {!rate.isDefault && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => update.mutate({ taxRateId: rate.id, isDefault: true })}
                        >
                          Make default
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          update.mutate({ taxRateId: rate.id, isActive: !rate.isActive })
                        }
                      >
                        {rate.isActive ? "Deactivate" : "Activate"}
                      </Button>
                      {!rate.isDefault && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() => setDeleteTarget(rate.id)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {update.error && (
        <Alert variant="destructive" className="max-w-lg">
          <AlertDescription>{getErrorMessage(update.error)}</AlertDescription>
        </Alert>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a tax rate</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ name, ratePercent, isDefault });
            }}
          >
            <FormField id="tax-name" label="Name">
              <Input
                id="tax-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField id="tax-rate" label="Rate (%)">
              <Input
                id="tax-rate"
                type="number"
                step="0.01"
                min={0}
                max={100}
                value={ratePercent}
                onChange={(e) => setRatePercent(Number(e.target.value))}
                required
              />
            </FormField>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={isDefault} onCheckedChange={(c) => setIsDefault(c === true)} />
              Set as default rate
            </label>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add tax rate"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this tax rate?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteRate.error && (
            <p className="text-destructive text-sm">{getErrorMessage(deleteRate.error)}</p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteRate.isPending}
              onClick={() => deleteTarget && deleteRate.mutate({ taxRateId: deleteTarget })}
            >
              {deleteRate.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
